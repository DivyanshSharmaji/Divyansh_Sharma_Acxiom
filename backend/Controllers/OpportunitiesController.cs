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
public class OpportunitiesController : ControllerBase
{
    private static readonly string[] ValidStages = { "Qualification", "Proposal", "Negotiation", "Won", "Lost" };

    private readonly ApplicationDbContext _db;
    private readonly IAuditService _audit;

    public OpportunitiesController(ApplicationDbContext db, IAuditService audit)
    {
        _db = db;
        _audit = audit;
    }

    private string CurrentUserId => User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;
    private bool IsSalesExecutive => User.IsInRole("SalesExecutive") && !User.IsInRole("Admin") && !User.IsInRole("Manager");

    private static string ResolveStatus(string stage)
    {
        if (stage == "Won") return "Won";
        if (stage == "Lost") return "Lost";
        return "Active";
    }

    private static string? ValidateBusinessRules(OpportunitySaveDto dto)
    {
        if (!ValidStages.Contains(dto.Stage))
        {
            return "Stage must be Qualification, Proposal, Negotiation, Won, or Lost.";
        }

        string status = ResolveStatus(dto.Stage);

        if (dto.Amount < 0 || (status == "Active" && dto.Amount <= 0))
        {
            return "Opportunity Amount must be greater than 0.";
        }

        if (dto.Probability < 0 || dto.Probability > 100)
        {
            return "Probability must be between 0 and 100.";
        }

        if (status == "Active" && dto.ExpectedCloseDate.Date < DateTime.Today)
        {
            return "Expected Close Date cannot be in the past.";
        }

        return null;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] string? search,
        [FromQuery] string? stage,
        [FromQuery] string? status)
    {
        var query = _db.Opportunities
            .Include(o => o.Customer)
            .Include(o => o.AssignedToUser)
            .AsQueryable();

        if (IsSalesExecutive)
        {
            query = query.Where(o => o.AssignedTo == CurrentUserId);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(o =>
                o.OpportunityName.ToLower().Contains(term) ||
                (o.Customer != null && o.Customer.CustomerName.ToLower().Contains(term)));
        }

        if (!string.IsNullOrWhiteSpace(stage))
        {
            query = query.Where(o => o.Stage == stage);
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            query = query.Where(o => o.Status == status);
        }

        var items = await query
            .OrderByDescending(o => o.CreatedDate)
            .Select(o => new OpportunityResponseDto
            {
                OpportunityId = o.OpportunityId,
                OpportunityName = o.OpportunityName,
                CustomerId = o.CustomerId,
                CustomerName = o.Customer != null ? o.Customer.CustomerName : "",
                LeadId = o.LeadId,
                Amount = o.Amount,
                Stage = o.Stage,
                Probability = o.Probability,
                WeightedPipeline = Math.Round(o.Amount * o.Probability / 100m, 2),
                ExpectedCloseDate = o.ExpectedCloseDate,
                Status = o.Status,
                Notes = o.Notes,
                CreatedDate = o.CreatedDate,
                AssignedTo = o.AssignedTo,
                AssignedToName = o.AssignedToUser != null ? o.AssignedToUser.FullName : ""
            })
            .ToListAsync();

        return Ok(items);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var opp = await _db.Opportunities
            .Include(o => o.Customer)
            .Include(o => o.AssignedToUser)
            .FirstOrDefaultAsync(o => o.OpportunityId == id);

        if (opp == null)
        {
            return NotFound(new { message = "Opportunity not found." });
        }

        if (IsSalesExecutive && opp.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        return Ok(new OpportunityResponseDto
        {
            OpportunityId = opp.OpportunityId,
            OpportunityName = opp.OpportunityName,
            CustomerId = opp.CustomerId,
            CustomerName = opp.Customer?.CustomerName ?? "",
            LeadId = opp.LeadId,
            Amount = opp.Amount,
            Stage = opp.Stage,
            Probability = opp.Probability,
            WeightedPipeline = Math.Round(opp.Amount * opp.Probability / 100m, 2),
            ExpectedCloseDate = opp.ExpectedCloseDate,
            Status = opp.Status,
            Notes = opp.Notes,
            CreatedDate = opp.CreatedDate,
            AssignedTo = opp.AssignedTo,
            AssignedToName = opp.AssignedToUser?.FullName ?? ""
        });
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] OpportunitySaveDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var ruleError = ValidateBusinessRules(dto);
        if (ruleError != null)
        {
            return BadRequest(new { message = ruleError });
        }

        var customer = await _db.Customers.FindAsync(dto.CustomerId);
        if (customer == null)
        {
            return BadRequest(new { message = "Selected customer does not exist." });
        }

        if (IsSalesExecutive && customer.AssignedTo != CurrentUserId)
        {
            return Forbid();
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

        var opp = new Opportunity
        {
            OpportunityName = dto.OpportunityName.Trim(),
            CustomerId = dto.CustomerId,
            LeadId = dto.LeadId,
            Amount = dto.Amount,
            Stage = dto.Stage,
            Probability = dto.Stage == "Won" ? 100 : (dto.Stage == "Lost" ? 0 : dto.Probability),
            ExpectedCloseDate = dto.ExpectedCloseDate.Date,
            Status = ResolveStatus(dto.Stage),
            Notes = dto.Notes?.Trim(),
            AssignedTo = assignedTo,
            CreatedDate = DateTime.UtcNow
        };

        _db.Opportunities.Add(opp);
        await _db.SaveChangesAsync();

        await _audit.LogAsync(CurrentUserId, "Create", "Opportunity", opp.OpportunityId.ToString(), null, new
        {
            opp.OpportunityName,
            opp.CustomerId,
            opp.Amount,
            opp.Stage,
            opp.Probability,
            opp.ExpectedCloseDate,
            opp.Status,
            opp.AssignedTo
        });

        return CreatedAtAction(nameof(GetById), new { id = opp.OpportunityId }, new { opp.OpportunityId });
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] OpportunitySaveDto dto)
    {
        if (!ModelState.IsValid)
        {
            return BadRequest(ModelState);
        }

        var opp = await _db.Opportunities.FindAsync(id);
        if (opp == null)
        {
            return NotFound(new { message = "Opportunity not found." });
        }

        if (IsSalesExecutive && opp.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        var ruleError = ValidateBusinessRules(dto);
        if (ruleError != null)
        {
            return BadRequest(new { message = ruleError });
        }

        var customer = await _db.Customers.FindAsync(dto.CustomerId);
        if (customer == null)
        {
            return BadRequest(new { message = "Selected customer does not exist." });
        }

        if (IsSalesExecutive && customer.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        var oldState = new
        {
            opp.OpportunityName,
            opp.CustomerId,
            opp.Amount,
            opp.Stage,
            opp.Probability,
            opp.ExpectedCloseDate,
            opp.Status,
            opp.AssignedTo
        };

        opp.OpportunityName = dto.OpportunityName.Trim();
        opp.CustomerId = dto.CustomerId;
        opp.LeadId = dto.LeadId;
        opp.Amount = dto.Amount;
        opp.Stage = dto.Stage;
        opp.Probability = dto.Stage == "Won" ? 100 : (dto.Stage == "Lost" ? 0 : dto.Probability);
        opp.ExpectedCloseDate = dto.ExpectedCloseDate.Date;
        opp.Status = ResolveStatus(dto.Stage);
        opp.Notes = dto.Notes?.Trim();

        if (!IsSalesExecutive && !string.IsNullOrWhiteSpace(dto.AssignedTo))
        {
            if (!await _db.Users.AnyAsync(u => u.Id == dto.AssignedTo))
            {
                return BadRequest(new { message = "Selected assigned user does not exist." });
            }
            opp.AssignedTo = dto.AssignedTo;
        }

        await _db.SaveChangesAsync();

        var newState = new
        {
            opp.OpportunityName,
            opp.CustomerId,
            opp.Amount,
            opp.Stage,
            opp.Probability,
            opp.ExpectedCloseDate,
            opp.Status,
            opp.AssignedTo
        };

        await _audit.LogAsync(CurrentUserId, "Update", "Opportunity", opp.OpportunityId.ToString(), oldState, newState);

        return Ok(new { message = "Opportunity updated successfully." });
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var opp = await _db.Opportunities.FindAsync(id);
        if (opp == null)
        {
            return NotFound(new { message = "Opportunity not found." });
        }

        if (IsSalesExecutive && opp.AssignedTo != CurrentUserId)
        {
            return Forbid();
        }

        var snapshot = new { opp.OpportunityName, opp.CustomerId, opp.Amount, opp.Stage, opp.Status };
        _db.Opportunities.Remove(opp);
        await _db.SaveChangesAsync();

        await _audit.LogAsync(CurrentUserId, "Delete", "Opportunity", id.ToString(), snapshot, null);

        return Ok(new { message = "Opportunity deleted successfully." });
    }
}