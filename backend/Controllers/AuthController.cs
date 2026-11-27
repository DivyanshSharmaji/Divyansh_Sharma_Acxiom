using System.Security.Claims;
using AcxiomCRM.Api.DTOs;
using AcxiomCRM.Api.Models;
using AcxiomCRM.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AcxiomCRM.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly SignInManager<ApplicationUser> _signInManager;
    private readonly IAuditService _audit;

    public AuthController(
        UserManager<ApplicationUser> userManager,
        SignInManager<ApplicationUser> signInManager,
        IAuditService audit)
    {
        _userManager = userManager;
        _signInManager = signInManager;
        _audit = audit;
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequestDto request)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var email = request.Email.Trim().ToLower();
        var user = await _userManager.FindByEmailAsync(email);

        if (user == null)
        {
            await _audit.LogAsync(null, "FailedLogin", "Auth", email, null, new { Reason = "User not found" });
            return Unauthorized(new { message = "Invalid email or password." });
        }

        if (!user.IsActive)
        {
            await _audit.LogAsync(user.Id, "FailedLogin", "Auth", user.Id, null, new { Reason = "Account inactive" });
            return StatusCode(StatusCodes.Status403Forbidden, new { message = "Your account is deactivated. Contact an administrator." });
        }

        var result = await _signInManager.PasswordSignInAsync(
            user,
            request.Password,
            isPersistent: false,
            lockoutOnFailure: true);

        if (result.IsLockedOut)
        {
            await _audit.LogAsync(user.Id, "AccountLocked", "Auth", user.Id, null, new { user.LockoutEnd });
            return StatusCode(StatusCodes.Status423Locked, new { message = "Account is temporarily locked due to multiple failed login attempts." });
        }

        if (!result.Succeeded)
        {
            await _audit.LogAsync(user.Id, "FailedLogin", "Auth", user.Id, null, new { FailedCount = user.AccessFailedCount });
            return Unauthorized(new { message = "Invalid email or password." });
        }

        var roles = await _userManager.GetRolesAsync(user);
        var primaryRole = roles.FirstOrDefault() ?? "SalesExecutive";

        await _audit.LogAsync(user.Id, "Login", "Auth", user.Id, null, new { Email = user.Email, Role = primaryRole });

        return Ok(new AuthUserDto
        {
            Id = user.Id,
            FullName = user.FullName,
            Email = user.Email ?? string.Empty,
            Role = primaryRole
        });
    }

    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterRequestDto request)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var email = request.Email.Trim().ToLower();
        var existing = await _userManager.FindByEmailAsync(email);
        if (existing != null)
        {
            return Conflict(new { message = "An account with this email already exists." });
        }

        var user = new ApplicationUser
        {
            FullName = request.FullName.Trim(),
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            IsActive = true,
            CreatedDate = DateTime.UtcNow
        };

        var createResult = await _userManager.CreateAsync(user, request.Password);
        if (!createResult.Succeeded)
        {
            var errors = createResult.Errors.Select(e => e.Description).ToList();
            return BadRequest(new { message = "Password or account validation failed.", errors });
        }

        await _userManager.AddToRoleAsync(user, "SalesExecutive");
        await _audit.LogAsync(user.Id, "Register", "User", user.Id, null, new { user.FullName, user.Email, Role = "SalesExecutive" });

        return StatusCode(StatusCodes.Status201Created, new AuthUserDto
        {
            Id = user.Id,
            FullName = user.FullName,
            Email = user.Email ?? string.Empty,
            Role = "SalesExecutive"
        });
    }

    [Authorize]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        await _signInManager.SignOutAsync();
        await _audit.LogAsync(userId, "Logout", "Auth", userId);

        return Ok(new { message = "Logged out successfully." });
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<IActionResult> Me()
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(userId))
        {
            return Unauthorized();
        }

        var user = await _userManager.FindByIdAsync(userId);
        if (user == null || !user.IsActive)
        {
            return Unauthorized();
        }

        var roles = await _userManager.GetRolesAsync(user);
        return Ok(new AuthUserDto
        {
            Id = user.Id,
            FullName = user.FullName,
            Email = user.Email ?? string.Empty,
            Role = roles.FirstOrDefault() ?? "SalesExecutive"
        });
    }

    // Used by frontend forms to populate "Assigned To" dropdowns
    [Authorize]
    [HttpGet("assignees")]
    public async Task<IActionResult> GetAssignees()
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        var isSalesOnly = User.IsInRole("SalesExecutive") && !User.IsInRole("Admin") && !User.IsInRole("Manager");

        var query = _userManager.Users.Where(u => u.IsActive);
        if (isSalesOnly)
        {
            query = query.Where(u => u.Id == userId);
        }

        var users = await query
            .OrderBy(u => u.FullName)
            .Select(u => new
            {
                u.Id,
                u.FullName,
                u.Email
            })
            .ToListAsync();

        return Ok(users);
    }
}