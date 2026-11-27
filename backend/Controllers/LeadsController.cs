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
public class LeadsController : ControllerBase
{
    private static readonly string[] ValidSources = { "Website", "LinkedIn", "Referral", "Advertisement", "Other" };
    private static readonly string[] ValidStatuses = { "New", "Contacted", "Qualified", "Unqualified", "Converted", "Lost" };

    private static readonly Dictionary<string, string[]> AllowedTransitions = new()
    {
        ["New"] = new[] { "New", "Contacted", "Qualified", "Unqualified", "Lost" },
        ["Contacted"] = new[] { "Contacted", "Qualified", "Unqualified", "Lost" },
        ["Qualified"] = new[] { "Qualified", "Unqualified", "Lost" },
        ["Unqualified"] = new[] { "Unqualified", "Contacted", "Lost" },
        ["Lost"] = new[] { "Lost", "Contacted" },
        ["Converted"] = new[] { "Converted" }
    };

    private readonly ApplicationDbContext _db;
    private readonly IAuditService _audit;
    private readonly ICodeGeneratorService _codeGen;

    public LeadsController(ApplicationDbContext db, IAuditService audit, ICodeGeneratorService codeGen)
    {
        _db = db;
        _audit = audit;
        _codeGen = codeGen;
    }

    private string CurrentUserId => User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;
    private bool IsSalesExecutive => User.IsInRole("SalesExecutive") && !User.IsInRole("Admin") && !User.IsInRole("Manager");

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] string? search,
        [FromQuery] string? status,
        [FromQuery] string? assignedTo)
    {
        var query = _db.Leads
            .Include(l => l.AssignedToUser)
            .AsQueryable();

        if (IsSalesExecutive)
        {
            query = query.Where(l => l.AssignedTo == CurrentUserId);
        }
        else if (!string.IsNullOrWhiteSpace(assignedTo))
        {
            query = query.Where(l => l.AssignedTo == assignedTo);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(l =>
                l.LeadName.ToLower().Contains(term) ||
                l.Email.ToLower().Contains(term) ||
                l.Phone.Contains(term) ||
                (l.CompanyName != null && l.CompanyName.ToLower().Contains(term)) ||
                l.LeadCode.ToLower().Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(l => l.Status == status);
        }

        var leads = await query
            .OrderByDescending(l => l.CreatedDate)
            .Select(l => new LeadResponseDto
            {
                LeadId = l.LeadId,
                LeadCode = l.LeadCode,
                LeadName = l.LeadName,
                Email = l.Email,
                Phone = l.Phone,
                CompanyName = l.CompanyName,
                Source = l.Source,
                Status = l.Status,
                Priority = l.Priority,
                ExpectedValue = l.ExpectedValue,
                Notes = l.Notes,
                CreatedDate = l.CreatedDate,
                AssignedTo = l.AssignedTo,
                AssignedToName = l.AssignedToUser != null ? l.AssignedToUser.FullName : ""
            })
            .ToListAsync();

        return Ok(leads);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var lead = await _db.Leads
            .Include(l => l.AssignedToUser)
            .Include(l => l.FollowUps)
            .Include(l => l.Activities)
            .FirstOrDefaultAsync(l => l.LeadId == id);

        if (lead == null)
        {
            return NotFound(new { message = "Lead not found." });
        }

        if (IsSalesExecutive && lead.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        return Ok(new
        {
            lead.LeadId,
            lead.LeadCode,
            lead.LeadName,
            lead.Email,
            lead.Phone,
            lead.CompanyName,
            lead.Source,
            lead.Status,
            lead.Priority,
            lead.ExpectedValue,
            lead.Notes,
            lead.CreatedDate,
            lead.AssignedTo,
            AssignedToName = lead.AssignedToUser?.FullName ?? "",
            FollowUps = lead.FollowUps.OrderByDescending(f => f.FollowUpDate).Select(f => new
            {
                f.FollowUpId,
                f.Subject,
                f.FollowUpType,
                f.FollowUpDate,
                f.Status,
                f.Remarks
            }),
            Activities = lead.Activities.OrderByDescending(a => a.ActivityDate).Select(a => new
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
    public async Task<IActionResult> Create([FromBody] LeadSaveDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        if (!ValidSources.Contains(dto.Source))
        {
            return BadRequest(new { message = "Invalid lead source selected." });
        }

        if (!ValidStatuses.Contains(dto.Status) || dto.Status == "Converted")
        {
            return BadRequest(new { message = "Invalid initial lead status. Use Convert Lead to mark a lead as Converted." });
        }

        var assignedTo = IsSalesExecutive || string.IsNullOrWhiteSpace(dto.AssignedTo)
            ? CurrentUserId
            : dto.AssignedTo;

        if (!await _db.Users.AnyAsync(u => u.Id == assignedTo))
        {
            return BadRequest(new { message = "Selected assigned user does not exist." });
        }

        var lead = new Lead
        {
            LeadCode = await _codeGen.NextLeadCodeAsync(),
            LeadName = dto.LeadName.Trim(),
            Email = dto.Email.Trim().ToLower(),
            Phone = dto.Phone.Trim(),
            CompanyName = dto.CompanyName?.Trim(),
            Source = dto.Source,
            Status = dto.Status,
            Priority = dto.Priority,
            ExpectedValue = dto.ExpectedValue,
            Notes = dto.Notes?.Trim(),
            CreatedBy = CurrentUserId,
            AssignedTo = assignedTo,
            CreatedDate = DateTime.UtcNow
        };

        _db.Leads.Add(lead);
        await _db.SaveChangesAsync();

        await _audit.LogAsync(CurrentUserId, "Create", "Lead", lead.LeadId.ToString(), null, new
        {
            lead.LeadCode,
            lead.LeadName,
            lead.Email,
            lead.Phone,
            lead.Source,
            lead.Status,
            lead.ExpectedValue,
            lead.AssignedTo
        });

        return CreatedAtAction(nameof(GetById), new { id = lead.LeadId }, new { lead.LeadId, lead.LeadCode });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] LeadSaveDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var lead = await _db.Leads.FindAsync(id);
        if (lead == null)
        {
            return NotFound(new { message = "Lead not found." });
        }

        if (IsSalesExecutive && lead.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        if (!ValidSources.Contains(dto.Source))
        {
            return BadRequest(new { message = "Invalid lead source selected." });
        }

        if (!ValidStatuses.Contains(dto.Status))
        {
            return BadRequest(new { message = "Invalid lead status selected." });
        }

        if (AllowedTransitions.TryGetValue(lead.Status, out var validNext) && !validNext.Contains(dto.Status))
        {
            return BadRequest(new { message = $"Cannot change lead status directly from '{lead.Status}' to '{dto.Status}'." });
        }

        var oldState = new
        {
            lead.LeadName,
            lead.Email,
            lead.Phone,
            lead.CompanyName,
            lead.Source,
            lead.Status,
            lead.Priority,
            lead.ExpectedValue,
            lead.AssignedTo
        };

        lead.LeadName = dto.LeadName.Trim();
        lead.Email = dto.Email.Trim().ToLower();
        lead.Phone = dto.Phone.Trim();
        lead.CompanyName = dto.CompanyName?.Trim();
        lead.Source = dto.Source;
        lead.Status = dto.Status;
        lead.Priority = dto.Priority;
        lead.ExpectedValue = dto.ExpectedValue;
        lead.Notes = dto.Notes?.Trim();

        if (!IsSalesExecutive && !string.IsNullOrWhiteSpace(dto.AssignedTo))
        {
            if (!await _db.Users.AnyAsync(u => u.Id == dto.AssignedTo))
            {
                return BadRequest(new { message = "Selected assigned user does not exist." });
            }
            lead.AssignedTo = dto.AssignedTo;
        }

        await _db.SaveChangesAsync();

        var newState = new
        {
            lead.LeadName,
            lead.Email,
            lead.Phone,
            lead.CompanyName,
            lead.Source,
            lead.Status,
            lead.Priority,
            lead.ExpectedValue,
            lead.AssignedTo
        };

        await _audit.LogAsync(CurrentUserId, "Update", "Lead", lead.LeadId.ToString(), oldState, newState);

        return Ok(new { message = "Lead updated successfully." });
    }

    [HttpPost("{id:int}/convert")]
    public async Task<IActionResult> ConvertLead(int id, [FromBody] LeadConvertDto? dto)
    {
        var lead = await _db.Leads.FindAsync(id);
        if (lead == null)
        {
            return NotFound(new { message = "Lead not found." });
        }

        if (IsSalesExecutive && lead.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        if (lead.Status == "Converted")
        {
            return BadRequest(new { message = "This lead has already been converted." });
        }

        if (lead.Status != "Qualified")
        {
            return BadRequest(new { message = "Only Qualified leads can be converted to a customer." });
        }

        bool duplicateCustomer = await _db.Customers.AnyAsync(c =>
            c.Email.ToLower() == lead.Email.ToLower() || c.Phone == lead.Phone);

        if (duplicateCustomer)
        {
            return Conflict(new { message = "A customer with this lead's email or phone already exists." });
        }

        dto ??= new LeadConvertDto();
        var dealAmount = dto.Amount ?? (lead.ExpectedValue > 0 ? lead.ExpectedValue : 10000m);
        var closeDate = dto.ExpectedCloseDate ?? DateTime.Today.AddDays(30);

        if (dto.CreateOpportunity)
        {
            if (dealAmount <= 0)
            {
                return BadRequest(new { message = "Opportunity Amount must be greater than 0." });
            }
            if (dto.Probability < 0 || dto.Probability > 100)
            {
                return BadRequest(new { message = "Probability must be between 0 and 100." });
            }
            if (closeDate.Date < DateTime.Today)
            {
                return BadRequest(new { message = "Expected Close Date cannot be in the past." });
            }
        }

        await using var tx = await _db.Database.BeginTransactionAsync();
        try
        {
            var customer = new Customer
            {
                CustomerCode = await _codeGen.NextCustomerCodeAsync(),
                CustomerName = lead.LeadName,
                Email = lead.Email,
                Phone = lead.Phone,
                CompanyName = lead.CompanyName,
                Status = "Active",
                Notes = lead.Notes,
                CreatedBy = CurrentUserId,
                AssignedTo = lead.AssignedTo,
                CreatedDate = DateTime.UtcNow
            };

            _db.Customers.Add(customer);
            await _db.SaveChangesAsync();

            int? createdOppId = null;
            if (dto.CreateOpportunity)
            {
                var opp = new Opportunity
                {
                    OpportunityName = string.IsNullOrWhiteSpace(dto.OpportunityName)
                        ? $"{lead.CompanyName ?? lead.LeadName} Deal"
                        : dto.OpportunityName.Trim(),
                    CustomerId = customer.CustomerId,
                    LeadId = lead.LeadId,
                    Amount = dealAmount,
                    Stage = "Qualification",
                    Probability = dto.Probability,
                    ExpectedCloseDate = closeDate.Date,
                    Status = "Active",
                    Notes = $"Converted from lead {lead.LeadCode}",
                    AssignedTo = lead.AssignedTo,
                    CreatedDate = DateTime.UtcNow
                };

                _db.Opportunities.Add(opp);
                await _db.SaveChangesAsync();
                createdOppId = opp.OpportunityId;
            }

            var oldStatus = lead.Status;
            lead.Status = "Converted";
            await _db.SaveChangesAsync();

            await _audit.LogAsync(CurrentUserId, "Convert", "Lead", lead.LeadId.ToString(),
                new { Status = oldStatus },
                new { Status = "Converted", CustomerId = customer.CustomerId, OpportunityId = createdOppId });

            await tx.CommitAsync();

            return Ok(new
            {
                message = "Lead converted successfully.",
                customerId = customer.CustomerId,
                customerCode = customer.CustomerCode,
                opportunityId = createdOppId
            });
        }
        catch
        {
            await tx.RollbackAsync();
            throw;
        }
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var lead = await _db.Leads.FindAsync(id);
        if (lead == null)
        {
            return NotFound(new { message = "Lead not found." });
        }

        if (IsSalesExecutive && lead.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        bool hasLinkedRecords = await _db.FollowUps.AnyAsync(f => f.LeadId == id)
            || await _db.Activities.AnyAsync(a => a.LeadId == id)
            || await _db.Opportunities.AnyAsync(o => o.LeadId == id);

        if (hasLinkedRecords)
        {
            var prevStatus = lead.Status;
            lead.Status = "Lost";
            await _db.SaveChangesAsync();

            await _audit.LogAsync(CurrentUserId, "Delete", "Lead", lead.LeadId.ToString(),
                new { Status = prevStatus },
                new { Status = "Lost", Note = "Soft-closed due to linked records" });

            return Ok(new { message = "Lead had linked records and was marked as Lost." });
        }

        var snapshot = new { lead.LeadCode, lead.LeadName, lead.Email, lead.Status };
        _db.Leads.Remove(lead);
        await _db.SaveChangesAsync();

        await _audit.LogAsync(CurrentUserId, "Delete", "Lead", id.ToString(), snapshot, null);

        return Ok(new { message = "Lead deleted successfully." });
    }
}