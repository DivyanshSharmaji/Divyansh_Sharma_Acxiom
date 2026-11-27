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
public class FollowUpsController : ControllerBase
{
    private static readonly string[] ValidTypes = { "Call", "Meeting", "Email", "Task" };
    private static readonly string[] ValidStatuses = { "Planned", "Completed", "Missed", "Cancelled" };

    private readonly ApplicationDbContext _db;
    private readonly IAuditService _audit;

    public FollowUpsController(ApplicationDbContext db, IAuditService audit)
    {
        _db = db;
        _audit = audit;
    }

    private string CurrentUserId => User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;
    private bool IsSalesExecutive => User.IsInRole("SalesExecutive") && !User.IsInRole("Admin") && !User.IsInRole("Manager");

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] string? search,
        [FromQuery] string? status,
        [FromQuery] string? filter,
        [FromQuery] DateTime? date,
        [FromQuery] string? assignedTo)
    {
        var query = _db.FollowUps
            .Include(f => f.Customer)
            .Include(f => f.Lead)
            .Include(f => f.AssignedToUser)
            .AsQueryable();

        if (IsSalesExecutive)
        {
            query = query.Where(f => f.AssignedTo == CurrentUserId);
        }
        else if (!string.IsNullOrWhiteSpace(assignedTo))
        {
            query = query.Where(f => f.AssignedTo == assignedTo);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(f => f.Status == status);
        }

        var today = DateTime.Today;
        if (string.Equals(filter, "upcoming", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(f => f.Status == "Planned" && f.FollowUpDate.Date >= today);
        }
        else if (string.Equals(filter, "overdue", StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(f => f.Status == "Planned" && f.FollowUpDate.Date < today);
        }

        if (date.HasValue)
        {
            var targetDate = date.Value.Date;
            query = query.Where(f => f.FollowUpDate.Date == targetDate);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(f =>
                f.Subject.ToLower().Contains(term) ||
                (f.Customer != null && f.Customer.CustomerName.ToLower().Contains(term)) ||
                (f.Lead != null && f.Lead.LeadName.ToLower().Contains(term)));
        }

        var rows = await query.OrderBy(f => f.FollowUpDate).ToListAsync();
        var list = new List<FollowUpResponseDto>();

        foreach (var f in rows)
        {
            string related = f.Customer != null
                ? $"Customer: {f.Customer.CustomerName}"
                : (f.Lead != null ? $"Lead: {f.Lead.LeadName}" : "-");

            list.Add(new FollowUpResponseDto
            {
                FollowUpId = f.FollowUpId,
                CustomerId = f.CustomerId,
                CustomerName = f.Customer?.CustomerName,
                LeadId = f.LeadId,
                LeadName = f.Lead?.LeadName,
                RelatedTo = related,
                FollowUpDate = f.FollowUpDate,
                FollowUpType = f.FollowUpType,
                Subject = f.Subject,
                Remarks = f.Remarks,
                Status = f.Status,
                IsOverdue = f.Status == "Planned" && f.FollowUpDate.Date < today,
                AssignedTo = f.AssignedTo,
                AssignedToName = f.AssignedToUser?.FullName ?? ""
            });
        }

        return Ok(list);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var f = await _db.FollowUps
            .Include(x => x.Customer)
            .Include(x => x.Lead)
            .Include(x => x.AssignedToUser)
            .FirstOrDefaultAsync(x => x.FollowUpId == id);

        if (f == null)
        {
            return NotFound(new { message = "Follow-up not found." });
        }

        if (IsSalesExecutive && f.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        return Ok(new FollowUpResponseDto
        {
            FollowUpId = f.FollowUpId,
            CustomerId = f.CustomerId,
            CustomerName = f.Customer?.CustomerName,
            LeadId = f.LeadId,
            LeadName = f.Lead?.LeadName,
            RelatedTo = f.Customer?.CustomerName ?? f.Lead?.LeadName ?? "-",
            FollowUpDate = f.FollowUpDate,
            FollowUpType = f.FollowUpType,
            Subject = f.Subject,
            Remarks = f.Remarks,
            Status = f.Status,
            IsOverdue = f.Status == "Planned" && f.FollowUpDate.Date < DateTime.Today,
            AssignedTo = f.AssignedTo,
            AssignedToName = f.AssignedToUser?.FullName ?? ""
        });
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] FollowUpSaveDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        if (!dto.CustomerId.HasValue && !dto.LeadId.HasValue)
        {
            return BadRequest(new { message = "Select at least a Customer or a Lead for the follow-up." });
        }

        if (!ValidTypes.Contains(dto.FollowUpType))
        {
            return BadRequest(new { message = "Follow-up type must be Call, Meeting, Email, or Task." });
        }

        if (!ValidStatuses.Contains(dto.Status))
        {
            return BadRequest(new { message = "Status must be Planned, Completed, Missed, or Cancelled." });
        }

        if (dto.FollowUpDate.Date < DateTime.Today)
        {
            return BadRequest(new { message = "Follow-up date cannot be earlier than today." });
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

        var followUp = new FollowUp
        {
            CustomerId = dto.CustomerId,
            LeadId = dto.LeadId,
            FollowUpDate = dto.FollowUpDate,
            FollowUpType = dto.FollowUpType,
            Subject = dto.Subject.Trim(),
            Remarks = dto.Remarks?.Trim(),
            Status = dto.Status,
            AssignedTo = assignedTo,
            CreatedDate = DateTime.UtcNow
        };

        _db.FollowUps.Add(followUp);
        await _db.SaveChangesAsync();

        await _audit.LogAsync(CurrentUserId, "Create", "FollowUp", followUp.FollowUpId.ToString(), null, new
        {
            followUp.CustomerId,
            followUp.LeadId,
            followUp.FollowUpDate,
            followUp.FollowUpType,
            followUp.Subject,
            followUp.Status,
            followUp.AssignedTo
        });

        return CreatedAtAction(nameof(GetById), new { id = followUp.FollowUpId }, new { followUp.FollowUpId });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] FollowUpSaveDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var followUp = await _db.FollowUps.FindAsync(id);
        if (followUp == null)
        {
            return NotFound(new { message = "Follow-up not found." });
        }

        if (IsSalesExecutive && followUp.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        if (!dto.CustomerId.HasValue && !dto.LeadId.HasValue)
        {
            return BadRequest(new { message = "Select at least a Customer or a Lead for the follow-up." });
        }

        if (!ValidTypes.Contains(dto.FollowUpType))
        {
            return BadRequest(new { message = "Follow-up type must be Call, Meeting, Email, or Task." });
        }

        if (!ValidStatuses.Contains(dto.Status))
        {
            return BadRequest(new { message = "Status must be Planned, Completed, Missed, or Cancelled." });
        }

        if (dto.Status == "Planned" && dto.FollowUpDate.Date < DateTime.Today)
        {
            return BadRequest(new { message = "Follow-up date cannot be earlier than today." });
        }

        var oldState = new
        {
            followUp.FollowUpDate,
            followUp.FollowUpType,
            followUp.Subject,
            followUp.Status,
            followUp.Remarks,
            followUp.AssignedTo
        };

        followUp.CustomerId = dto.CustomerId;
        followUp.LeadId = dto.LeadId;
        followUp.FollowUpDate = dto.FollowUpDate;
        followUp.FollowUpType = dto.FollowUpType;
        followUp.Subject = dto.Subject.Trim();
        followUp.Remarks = dto.Remarks?.Trim();
        followUp.Status = dto.Status;

        if (!IsSalesExecutive && !string.IsNullOrWhiteSpace(dto.AssignedTo))
        {
            if (!await _db.Users.AnyAsync(u => u.Id == dto.AssignedTo))
            {
                return BadRequest(new { message = "Selected assigned user does not exist." });
            }
            followUp.AssignedTo = dto.AssignedTo;
        }

        await _db.SaveChangesAsync();

        var newState = new
        {
            followUp.FollowUpDate,
            followUp.FollowUpType,
            followUp.Subject,
            followUp.Status,
            followUp.Remarks,
            followUp.AssignedTo
        };

        await _audit.LogAsync(CurrentUserId, "Update", "FollowUp", followUp.FollowUpId.ToString(), oldState, newState);

        return Ok(new { message = "Follow-up updated successfully." });
    }

    [HttpPost("{id:int}/complete")]
    public async Task<IActionResult> Complete(int id)
    {
        var followUp = await _db.FollowUps.FindAsync(id);
        if (followUp == null)
        {
            return NotFound(new { message = "Follow-up not found." });
        }

        if (IsSalesExecutive && followUp.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        var oldStatus = followUp.Status;
        followUp.Status = "Completed";
        await _db.SaveChangesAsync();

        await _audit.LogAsync(CurrentUserId, "Complete", "FollowUp", followUp.FollowUpId.ToString(),
            new { Status = oldStatus },
            new { Status = "Completed" });

        return Ok(new { message = "Follow-up marked as Completed." });
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var followUp = await _db.FollowUps.FindAsync(id);
        if (followUp == null)
        {
            return NotFound(new { message = "Follow-up not found." });
        }

        if (IsSalesExecutive && followUp.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        var snapshot = new { followUp.Subject, followUp.FollowUpDate, followUp.Status };
        _db.FollowUps.Remove(followUp);
        await _db.SaveChangesAsync();

        await _audit.LogAsync(CurrentUserId, "Delete", "FollowUp", id.ToString(), snapshot, null);

        return Ok(new { message = "Follow-up deleted successfully." });
    }
}