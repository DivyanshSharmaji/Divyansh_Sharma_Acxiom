using System.Security.Claims;
using AcxiomCRM.Api.DTOs;
using AcxiomCRM.Api.Models;
using AcxiomCRM.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AcxiomCRM.Api.Controllers;

[Authorize(Roles = "Admin")]
[ApiController]
[Route("api/[controller]")]
public class UsersController : ControllerBase
{
    private static readonly string[] ValidRoles = { "Admin", "Manager", "SalesExecutive" };

    private readonly UserManager<ApplicationUser> _userManager;
    private readonly IAuditService _audit;

    public UsersController(UserManager<ApplicationUser> userManager, IAuditService audit)
    {
        _userManager = userManager;
        _audit = audit;
    }

    private string CurrentUserId => User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] string? search, [FromQuery] string? role)
    {
        var query = _userManager.Users.AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(u =>
                u.FullName.ToLower().Contains(term) ||
                (u.Email != null && u.Email.ToLower().Contains(term)));
        }

        var users = await query.OrderByDescending(u => u.CreatedDate).ToListAsync();
        var result = new List<UserResponseDto>();

        foreach (var u in users)
        {
            var roles = await _userManager.GetRolesAsync(u);
            var primaryRole = roles.FirstOrDefault() ?? "SalesExecutive";

            if (!string.IsNullOrWhiteSpace(role) && !string.Equals(primaryRole, role, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            result.Add(new UserResponseDto
            {
                Id = u.Id,
                FullName = u.FullName,
                Email = u.Email ?? string.Empty,
                Role = primaryRole,
                IsActive = u.IsActive,
                IsLockedOut = u.LockoutEnd.HasValue && u.LockoutEnd > DateTimeOffset.UtcNow,
                LockoutEnd = u.LockoutEnd,
                AccessFailedCount = u.AccessFailedCount,
                CreatedDate = u.CreatedDate
            });
        }

        return Ok(result);
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateUserDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        if (!ValidRoles.Contains(dto.Role))
        {
            return BadRequest(new { message = "Role must be Admin, Manager, or SalesExecutive." });
        }

        var email = dto.Email.Trim().ToLower();
        if (await _userManager.FindByEmailAsync(email) != null)
        {
            return Conflict(new { message = "A user with this email already exists." });
        }

        var user = new ApplicationUser
        {
            FullName = dto.FullName.Trim(),
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            IsActive = dto.IsActive,
            CreatedDate = DateTime.UtcNow
        };

        var createResult = await _userManager.CreateAsync(user, dto.Password);
        if (!createResult.Succeeded)
        {
            var errors = createResult.Errors.Select(e => e.Description).ToList();
            return BadRequest(new { message = "Unable to create user.", errors });
        }

        await _userManager.AddToRoleAsync(user, dto.Role);

        await _audit.LogAsync(CurrentUserId, "Create", "User", user.Id, null, new
        {
            user.FullName,
            user.Email,
            Role = dto.Role,
            user.IsActive
        });

        return StatusCode(StatusCodes.Status201Created, new { user.Id, user.Email, Role = dto.Role });
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, [FromBody] UpdateUserDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        if (!ValidRoles.Contains(dto.Role))
        {
            return BadRequest(new { message = "Role must be Admin, Manager, or SalesExecutive." });
        }

        var user = await _userManager.FindByIdAsync(id);
        if (user == null)
        {
            return NotFound(new { message = "User not found." });
        }

        var currentRoles = await _userManager.GetRolesAsync(user);
        var oldRole = currentRoles.FirstOrDefault() ?? "SalesExecutive";
        var oldState = new { user.FullName, Role = oldRole, user.IsActive };

        user.FullName = dto.FullName.Trim();
        user.IsActive = dto.IsActive;
        await _userManager.UpdateAsync(user);

        bool roleChanged = !string.Equals(oldRole, dto.Role, StringComparison.OrdinalIgnoreCase);
        if (roleChanged)
        {
            if (currentRoles.Any())
            {
                await _userManager.RemoveFromRolesAsync(user, currentRoles);
            }
            await _userManager.AddToRoleAsync(user, dto.Role);
        }

        var newState = new { user.FullName, Role = dto.Role, user.IsActive };
        var actionName = roleChanged ? "RoleChange" : "Update";

        await _audit.LogAsync(CurrentUserId, actionName, "User", user.Id, oldState, newState);

        return Ok(new { message = "User updated successfully." });
    }

    [HttpPost("{id}/reset-password")]
    public async Task<IActionResult> ResetPassword(string id, [FromBody] ResetPasswordDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var user = await _userManager.FindByIdAsync(id);
        if (user == null)
        {
            return NotFound(new { message = "User not found." });
        }

        var token = await _userManager.GeneratePasswordResetTokenAsync(user);
        var result = await _userManager.ResetPasswordAsync(user, token, dto.NewPassword);

        if (!result.Succeeded)
        {
            var errors = result.Errors.Select(e => e.Description).ToList();
            return BadRequest(new { message = "Password reset failed.", errors });
        }

        await _audit.LogAsync(CurrentUserId, "PasswordReset", "User", user.Id, null, new { Note = "Password reset by Admin" });

        return Ok(new { message = "Password reset successfully." });
    }

    [HttpPost("{id}/unlock")]
    public async Task<IActionResult> Unlock(string id)
    {
        var user = await _userManager.FindByIdAsync(id);
        if (user == null)
        {
            return NotFound(new { message = "User not found." });
        }

        await _userManager.SetLockoutEndDateAsync(user, null);
        await _userManager.ResetAccessFailedCountAsync(user);

        await _audit.LogAsync(CurrentUserId, "AccountUnlocked", "User", user.Id, null, new { UnlockedBy = CurrentUserId });

        return Ok(new { message = "User account unlocked." });
    }
}