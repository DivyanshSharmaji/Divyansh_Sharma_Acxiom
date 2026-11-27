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
public class ActivitiesController : ControllerBase
{
    private static readonly string[] ValidTypes = { "Call", "Meeting", "Email", "Task" };
    private static readonly string[] ValidStatuses = { "Pending", "Completed", "Cancelled" };

    private readonly ApplicationDbContext _db;
    private readonly IAuditService _audit;

    public ActivitiesController(ApplicationDbContext db, IAuditService audit)
    {
        _db = db;
        _audit = audit;
    }

    private string CurrentUserId => User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;
    private bool IsSalesExecutive => User.IsInRole("SalesExecutive") && !User.IsInRole("Admin") && !User.IsInRole("Manager");

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] string? search,
        [FromQuery] string? type,
        [FromQuery] string? status,
        [FromQuery] DateTime? date,
        [FromQuery] string? assignedTo)
    {
        var query = _db.Activities
            .Include(a => a.Customer)
            .Include(a => a.Lead)
            .Include(a => a.AssignedToUser)
            .AsQueryable();

        if (IsSalesExecutive)
        {
            query = query.Where(a => a.AssignedTo == CurrentUserId);
        }
        else if (!string.IsNullOrWhiteSpace(assignedTo))
        {
            query = query.Where(a => a.AssignedTo == assignedTo);
        }

        if (!string.IsNullOrWhiteSpace(type))
        {
            query = query.Where(a => a.ActivityType == type);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(a => a.Status == status);
        }

        if (date.HasValue)
        {
            var target = date.Value.Date;
            query = query.Where(a => a.ActivityDate.Date == target);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(a =>
                a.Subject.ToLower().Contains(term) ||
                (a.Description != null && a.Description.ToLower().Contains(term)) ||
                (a.Customer != null && a.Customer.CustomerName.ToLower().Contains(term)) ||
                (a.Lead != null && a.Lead.LeadName.ToLower().Contains(term)));
        }

        var rows = await query.OrderByDescending(a => a.ActivityDate).ToListAsync();
        var result = new List<ActivityResponseDto>();

        foreach (var a in rows)
        {
            string related = a.Customer != null
                ? $"Customer: {a.Customer.CustomerName}"
                : (a.Lead != null ? $"Lead: {a.Lead.LeadName}" : "-");

            result.Add(new ActivityResponseDto
            {
                ActivityId = a.ActivityId,
                ActivityType = a.ActivityType,
                Subject = a.Subject,
                Description = a.Description,
                ActivityDate = a.ActivityDate,
                CustomerId = a.CustomerId,
                CustomerName = a.Customer?.CustomerName,
                LeadId = a.LeadId,
                LeadName = a.Lead?.LeadName,
                RelatedTo = related,
                Status = a.Status,
                AssignedTo = a.AssignedTo,
                AssignedToName = a.AssignedToUser?.FullName ?? ""
            });
        }

        return Ok(result);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var a = await _db.Activities
            .Include(x => x.Customer)
            .Include(x => x.Lead)
            .Include(x => x.AssignedToUser)
            .FirstOrDefaultAsync(x => x.ActivityId == id);

        if (a == null)
        {
            return NotFound(new { message = "Activity not found." });
        }

        if (IsSalesExecutive && a.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        return Ok(new ActivityResponseDto
        {
            ActivityId = a.ActivityId,
            ActivityType = a.ActivityType,
            Subject = a.Subject,
            Description = a.Description,
            ActivityDate = a.ActivityDate,
            CustomerId = a.CustomerId,
            CustomerName = a.Customer?.CustomerName,
            LeadId = a.LeadId,
            LeadName = a.Lead?.LeadName,
            RelatedTo = a.Customer?.CustomerName ?? a.Lead?.LeadName ?? "-",
            Status = a.Status,
            AssignedTo = a.AssignedTo,
            AssignedToName = a.AssignedToUser?.FullName ?? ""
        });
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] ActivitySaveDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        if (!dto.CustomerId.HasValue && !dto.LeadId.HasValue)
        {
            return BadRequest(new { message = "Select at least a Customer or a Lead for this activity." });
        }

        if (!ValidTypes.Contains(dto.ActivityType))
        {
            return BadRequest(new { message = "Activity Type must be Call, Meeting, Email, or Task." });
        }

        if (!ValidStatuses.Contains(dto.Status))
        {
            return BadRequest(new { message = "Status must be Pending, Completed, or Cancelled." });
        }

        if (dto.CustomerId.HasValue && !await _db.Customers.AnyAsync(c => c.CustomerId == dto.CustomerId.Value))
        {
            return BadRequest(new { message = "Selected customer does not exist." });
        }

        if (dto.LeadId.HasValue && !await _db.Leads.AnyAsync(l => l.LeadId == dto.LeadId.Value))
        {
            return BadRequest(new { message = "Selected lead does not exist." });
        }

        var assignedTo = IsSalesExecutive || string.IsNullOrWhiteSpace(dto.AssignedTo)
            ? CurrentUserId
            : dto.AssignedTo;

        if (!await _db.Users.AnyAsync(u => u.Id == assignedTo))
        {
            return BadRequest(new { message = "Selected assigned user does not exist." });
        }

        var activity = new CrmActivity
        {
            ActivityType = dto.ActivityType,
            Subject = dto.Subject.Trim(),
            Description = dto.Description?.Trim(),
            ActivityDate = dto.ActivityDate,
            CustomerId = dto.CustomerId,
            LeadId = dto.LeadId,
            Status = dto.Status,
            AssignedTo = assignedTo
        };

        _db.Activities.Add(activity);
        await _db.SaveChangesAsync();

        await _audit.LogAsync(CurrentUserId, "Create", "Activity", activity.ActivityId.ToString(), null, new
        {
            activity.ActivityType,
            activity.Subject,
            activity.ActivityDate,
            activity.CustomerId,
            activity.LeadId,
            activity.Status,
            activity.AssignedTo
        });

        return CreatedAtAction(nameof(GetById), new { id = activity.ActivityId }, new { activity.ActivityId });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] ActivitySaveDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var activity = await _db.Activities.FindAsync(id);
        if (activity == null)
        {
            return NotFound(new { message = "Activity not found." });
        }

        if (IsSalesExecutive && activity.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        if (!dto.CustomerId.HasValue && !dto.LeadId.HasValue)
        {
            return BadRequest(new { message = "Select at least a Customer or a Lead for this activity." });
        }

        if (!ValidTypes.Contains(dto.ActivityType))
        {
            return BadRequest(new { message = "Activity Type must be Call, Meeting, Email, or Task." });
        }

        if (!ValidStatuses.Contains(dto.Status))
        {
            return BadRequest(new { message = "Status must be Pending, Completed, or Cancelled." });
        }

        var oldState = new
        {
            activity.ActivityType,
            activity.Subject,
            activity.ActivityDate,
            activity.Status,
            activity.AssignedTo
        };

        activity.ActivityType = dto.ActivityType;
        activity.Subject = dto.Subject.Trim();
        activity.Description = dto.Description?.Trim();
        activity.ActivityDate = dto.ActivityDate;
        activity.CustomerId = dto.CustomerId;
        activity.LeadId = dto.LeadId;
        activity.Status = dto.Status;

        if (!IsSalesExecutive && !string.IsNullOrWhiteSpace(dto.AssignedTo))
        {
            if (!await _db.Users.AnyAsync(u => u.Id == dto.AssignedTo))
            {
                return BadRequest(new { message = "Selected assigned user does not exist." });
            }
            activity.AssignedTo = dto.AssignedTo;
        }

        await _db.SaveChangesAsync();

        var newState = new
        {
            activity.ActivityType,
            activity.Subject,
            activity.ActivityDate,
            activity.Status,
            activity.AssignedTo
        };

        await _audit.LogAsync(CurrentUserId, "Update", "Activity", activity.ActivityId.ToString(), oldState, newState);

        return Ok(new { message = "Activity updated successfully." });
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var activity = await _db.Activities.FindAsync(id);
        if (activity == null)
        {
            return NotFound(new { message = "Activity not found." });
        }

        if (IsSalesExecutive && activity.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        var snapshot = new { activity.ActivityType, activity.Subject, activity.ActivityDate, activity.Status };
        _db.Activities.Remove(activity);
        await _db.SaveChangesAsync();

        await _audit.LogAsync(CurrentUserId, "Delete", "Activity", id.ToString(), snapshot, null);

        return Ok(new { message = "Activity deleted successfully." });
    }
}