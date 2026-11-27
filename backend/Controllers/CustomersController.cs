using System.Security.Claims;
using AcxiomCRM.Api.Data;
using AcxiomCRM.Api.DTOs;
using AcxiomCRM.Api.Models;
using AcxiomCRM.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AcxiomCRM.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public class CustomersController : ControllerBase
{
    private readonly ApplicationDbContext _db;
    private readonly IAuditService _audit;
    private readonly ICodeGeneratorService _codeGen;

    public CustomersController(
        ApplicationDbContext db,
        IAuditService audit,
        ICodeGeneratorService codeGen)
    {
        _db = db;
        _audit = audit;
        _codeGen = codeGen;
    }

    private string CurrentUserId => User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;
    private bool IsSalesExecutive => User.IsInRole("SalesExecutive") && !User.IsInRole("Admin") && !User.IsInRole("Manager");

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] string? search, [FromQuery] string? status)
    {
        var query = _db.Customers
            .Include(c => c.AssignedToUser)
            .AsQueryable();

        if (IsSalesExecutive)
        {
            query = query.Where(c => c.AssignedTo == CurrentUserId);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(c =>
                c.CustomerName.ToLower().Contains(term) ||
                c.Email.ToLower().Contains(term) ||
                c.Phone.Contains(term) ||
                (c.CompanyName != null && c.CompanyName.ToLower().Contains(term)) ||
                c.CustomerCode.ToLower().Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(c => c.Status == status);
        }

        var items = await query
            .OrderByDescending(c => c.CreatedDate)
            .Select(c => new CustomerResponseDto
            {
                CustomerId = c.CustomerId,
                CustomerCode = c.CustomerCode,
                CustomerName = c.CustomerName,
                Email = c.Email,
                Phone = c.Phone,
                CompanyName = c.CompanyName,
                Address = c.Address,
                City = c.City,
                State = c.State,
                Status = c.Status,
                Notes = c.Notes,
                CreatedDate = c.CreatedDate,
                ModifiedDate = c.ModifiedDate,
                AssignedTo = c.AssignedTo,
                AssignedToName = c.AssignedToUser != null ? c.AssignedToUser.FullName : ""
            })
            .ToListAsync();

        return Ok(items);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var customer = await _db.Customers
            .Include(c => c.AssignedToUser)
            .Include(c => c.Opportunities)
            .Include(c => c.FollowUps)
            .Include(c => c.Activities)
            .FirstOrDefaultAsync(c => c.CustomerId == id);

        if (customer == null)
        {
            return NotFound(new { message = "Customer not found." });
        }

        if (IsSalesExecutive && customer.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        return Ok(new
        {
            customer.CustomerId,
            customer.CustomerCode,
            customer.CustomerName,
            customer.Email,
            customer.Phone,
            customer.CompanyName,
            customer.Address,
            customer.City,
            customer.State,
            customer.Status,
            customer.Notes,
            customer.CreatedDate,
            customer.ModifiedDate,
            customer.AssignedTo,
            AssignedToName = customer.AssignedToUser?.FullName ?? "",
            Opportunities = customer.Opportunities.Select(o => new
            {
                o.OpportunityId,
                o.OpportunityName,
                o.Amount,
                o.Stage,
                o.Probability,
                o.ExpectedCloseDate,
                o.Status
            }),
            FollowUps = customer.FollowUps.OrderByDescending(f => f.FollowUpDate).Select(f => new
            {
                f.FollowUpId,
                f.Subject,
                f.FollowUpType,
                f.FollowUpDate,
                f.Status,
                f.Remarks
            }),
            Activities = customer.Activities.OrderByDescending(a => a.ActivityDate).Select(a => new
            {
                a.ActivityId,
                a.ActivityType,
                a.Subject,
                a.Description,
                a.ActivityDate,
                a.Status
            })
        });
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CustomerSaveDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var email = dto.Email.Trim().ToLower();
        var phone = dto.Phone.Trim();

        bool emailExists = await _db.Customers.AnyAsync(c => c.Email.ToLower() == email);
        if (emailExists)
        {
            return Conflict(new { message = "A customer with this email address already exists." });
        }

        bool phoneExists = await _db.Customers.AnyAsync(c => c.Phone == phone);
        if (phoneExists)
        {
            return Conflict(new { message = "A customer with this phone number already exists." });
        }

        var assignedTo = IsSalesExecutive || string.IsNullOrWhiteSpace(dto.AssignedTo)
            ? CurrentUserId
            : dto.AssignedTo;

        bool assigneeExists = await _db.Users.AnyAsync(u => u.Id == assignedTo);
        if (!assigneeExists)
        {
            return BadRequest(new { message = "Selected assigned user does not exist." });
        }

        var customer = new Customer
        {
            CustomerCode = await _codeGen.NextCustomerCodeAsync(),
            CustomerName = dto.CustomerName.Trim(),
            Email = email,
            Phone = phone,
            CompanyName = dto.CompanyName?.Trim(),
            Address = dto.Address?.Trim(),
            City = dto.City?.Trim(),
            State = dto.State?.Trim(),
            Status = dto.Status,
            Notes = dto.Notes?.Trim(),
            CreatedBy = CurrentUserId,
            AssignedTo = assignedTo,
            CreatedDate = DateTime.UtcNow
        };

        _db.Customers.Add(customer);
        await _db.SaveChangesAsync();

        await _audit.LogAsync(CurrentUserId, "Create", "Customer", customer.CustomerId.ToString(), null, new
        {
            customer.CustomerCode,
            customer.CustomerName,
            customer.Email,
            customer.Phone,
            customer.CompanyName,
            customer.Status,
            customer.AssignedTo
        });

        return CreatedAtAction(nameof(GetById), new { id = customer.CustomerId }, new { customer.CustomerId, customer.CustomerCode });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] CustomerSaveDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var customer = await _db.Customers.FindAsync(id);
        if (customer == null)
        {
            return NotFound(new { message = "Customer not found." });
        }

        if (IsSalesExecutive && customer.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        var email = dto.Email.Trim().ToLower();
        var phone = dto.Phone.Trim();

        bool duplicateEmail = await _db.Customers.AnyAsync(c => c.CustomerId != id && c.Email.ToLower() == email);
        if (duplicateEmail)
        {
            return Conflict(new { message = "Another customer already uses this email address." });
        }

        bool duplicatePhone = await _db.Customers.AnyAsync(c => c.CustomerId != id && c.Phone == phone);
        if (duplicatePhone)
        {
            return Conflict(new { message = "Another customer already uses this phone number." });
        }

        var oldValues = new
        {
            customer.CustomerName,
            customer.Email,
            customer.Phone,
            customer.CompanyName,
            customer.Address,
            customer.City,
            customer.State,
            customer.Status,
            customer.AssignedTo
        };

        customer.CustomerName = dto.CustomerName.Trim();
        customer.Email = email;
        customer.Phone = phone;
        customer.CompanyName = dto.CompanyName?.Trim();
        customer.Address = dto.Address?.Trim();
        customer.City = dto.City?.Trim();
        customer.State = dto.State?.Trim();
        customer.Status = dto.Status;
        customer.Notes = dto.Notes?.Trim();
        customer.ModifiedDate = DateTime.UtcNow;

        if (!IsSalesExecutive && !string.IsNullOrWhiteSpace(dto.AssignedTo))
        {
            bool assigneeExists = await _db.Users.AnyAsync(u => u.Id == dto.AssignedTo);
            if (!assigneeExists)
            {
                return BadRequest(new { message = "Selected assigned user does not exist." });
            }
            customer.AssignedTo = dto.AssignedTo;
        }

        await _db.SaveChangesAsync();

        var newValues = new
        {
            customer.CustomerName,
            customer.Email,
            customer.Phone,
            customer.CompanyName,
            customer.Address,
            customer.City,
            customer.State,
            customer.Status,
            customer.AssignedTo
        };

        await _audit.LogAsync(CurrentUserId, "Update", "Customer", customer.CustomerId.ToString(), oldValues, newValues);

        return Ok(new { message = "Customer updated successfully." });
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var customer = await _db.Customers.FindAsync(id);
        if (customer == null)
        {
            return NotFound(new { message = "Customer not found." });
        }

        if (IsSalesExecutive && customer.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        var oldStatus = customer.Status;
        customer.Status = "Inactive";
        customer.ModifiedDate = DateTime.UtcNow;

        await _db.SaveChangesAsync();

        await _audit.LogAsync(CurrentUserId, "Delete", "Customer", customer.CustomerId.ToString(),
            new { Status = oldStatus },
            new { Status = "Inactive" });

        return Ok(new { message = "Customer deactivated successfully." });
    }
}