using System.Security.Claims;
using AcxiomCRM.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AcxiomCRM.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public class ReportsController : ControllerBase
{
    private readonly ApplicationDbContext _db;

    public ReportsController(ApplicationDbContext db)
    {
        _db = db;
    }

    private string CurrentUserId => User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;
    private bool IsSalesExecutive => User.IsInRole("SalesExecutive") && !User.IsInRole("Admin") && !User.IsInRole("Manager");

    [HttpGet("customers")]
    public async Task<IActionResult> CustomerReport([FromQuery] string? status)
    {
        var query = _db.Customers.Include(c => c.AssignedToUser).AsQueryable();
        if (IsSalesExecutive) query = query.Where(c => c.AssignedTo == CurrentUserId);
        if (!string.IsNullOrWhiteSpace(status)) query = query.Where(c => c.Status == status);

        var rows = await query
            .OrderByDescending(c => c.CreatedDate)
            .Select(c => new
            {
                c.CustomerCode,
                c.CustomerName,
                c.CompanyName,
                c.Email,
                c.Phone,
                c.Status,
                Owner = c.AssignedToUser != null ? c.AssignedToUser.FullName : "",
                c.CreatedDate
            })
            .ToListAsync();

        return Ok(rows);
    }

    [HttpGet("leads")]
    public async Task<IActionResult> LeadReport([FromQuery] string? status)
    {
        var query = _db.Leads.Include(l => l.AssignedToUser).AsQueryable();
        if (IsSalesExecutive) query = query.Where(l => l.AssignedTo == CurrentUserId);
        if (!string.IsNullOrWhiteSpace(status)) query = query.Where(l => l.Status == status);

        var rows = await query
            .OrderByDescending(l => l.CreatedDate)
            .Select(l => new
            {
                l.LeadCode,
                l.LeadName,
                l.CompanyName,
                l.Source,
                l.Status,
                l.ExpectedValue,
                Owner = l.AssignedToUser != null ? l.AssignedToUser.FullName : "",
                l.CreatedDate
            })
            .ToListAsync();

        return Ok(rows);
    }

    [HttpGet("followups")]
    public async Task<IActionResult> FollowUpReport()
    {
        var query = _db.FollowUps
            .Include(f => f.Customer)
            .Include(f => f.Lead)
            .Include(f => f.AssignedToUser)
            .AsQueryable();

        if (IsSalesExecutive) query = query.Where(f => f.AssignedTo == CurrentUserId);

        var today = DateTime.Today;
        var rows = await query.OrderBy(f => f.FollowUpDate).ToListAsync();

        var data = rows.Select(f => new
        {
            f.FollowUpId,
            f.Subject,
            f.FollowUpType,
            RelatedTo = f.Customer != null ? f.Customer.CustomerName : (f.Lead != null ? f.Lead.LeadName : "-"),
            f.FollowUpDate,
            f.Status,
            IsOverdue = f.Status == "Planned" && f.FollowUpDate.Date < today,
            Owner = f.AssignedToUser?.FullName ?? ""
        }).ToList();

        return Ok(new
        {
            Summary = new
            {
                Planned = data.Count(x => x.Status == "Planned"),
                Completed = data.Count(x => x.Status == "Completed"),
                Missed = data.Count(x => x.Status == "Missed"),
                Overdue = data.Count(x => x.IsOverdue)
            },
            Items = data
        });
    }

    [HttpGet("pipeline")]
    public async Task<IActionResult> PipelineReport()
    {
        var query = _db.Opportunities
            .Include(o => o.Customer)
            .Include(o => o.AssignedToUser)
            .AsQueryable();

        if (IsSalesExecutive) query = query.Where(o => o.AssignedTo == CurrentUserId);

        var opps = await query.ToListAsync();

        var byStage = opps
            .GroupBy(o => o.Stage)
            .Select(g => new
            {
                Stage = g.Key,
                Count = g.Count(),
                TotalAmount = g.Sum(x => x.Amount),
                WeightedAmount = g.Sum(x => Math.Round(x.Amount * x.Probability / 100m, 2))
            })
            .ToList();

        var byOwner = opps
            .GroupBy(o => o.AssignedToUser?.FullName ?? "Unassigned")
            .Select(g => new
            {
                Owner = g.Key,
                DealCount = g.Count(),
                TotalAmount = g.Sum(x => x.Amount),
                WeightedAmount = g.Sum(x => Math.Round(x.Amount * x.Probability / 100m, 2))
            })
            .ToList();

        var items = opps.Select(o => new
        {
            o.OpportunityId,
            o.OpportunityName,
            CustomerName = o.Customer?.CustomerName ?? "",
            o.Stage,
            o.Amount,
            o.Probability,
            WeightedPipeline = Math.Round(o.Amount * o.Probability / 100m, 2),
            o.ExpectedCloseDate,
            o.Status,
            Owner = o.AssignedToUser?.FullName ?? ""
        }).ToList();

        return Ok(new { ByStage = byStage, ByOwner = byOwner, Items = items });
    }

    [HttpGet("conversion")]
    public async Task<IActionResult> ConversionReport()
    {
        var leadsQuery = _db.Leads.AsQueryable();
        var oppsQuery = _db.Opportunities.AsQueryable();

        if (IsSalesExecutive)
        {
            leadsQuery = leadsQuery.Where(l => l.AssignedTo == CurrentUserId);
            oppsQuery = oppsQuery.Where(o => o.AssignedTo == CurrentUserId);
        }

        var leads = await leadsQuery.ToListAsync();
        var opps = await oppsQuery.ToListAsync();

        int totalLeads = leads.Count;
        int convertedLeads = leads.Count(l => l.Status == "Converted");
        double leadConversionRate = totalLeads == 0 ? 0 : Math.Round((double)convertedLeads * 100 / totalLeads, 2);

        int closedOpps = opps.Count(o => o.Stage == "Won" || o.Stage == "Lost");
        int wonOpps = opps.Count(o => o.Stage == "Won");
        double winRate = closedOpps == 0 ? 0 : Math.Round((double)wonOpps * 100 / closedOpps, 2);

        return Ok(new
        {
            TotalLeads = totalLeads,
            ConvertedLeads = convertedLeads,
            NotConvertedLeads = totalLeads - convertedLeads,
            LeadConversionRate = leadConversionRate,
            TotalOpportunities = opps.Count,
            WonOpportunities = wonOpps,
            LostOpportunities = opps.Count(o => o.Stage == "Lost"),
            OpportunityWinRate = winRate,
            TotalWonRevenue = opps.Where(o => o.Stage == "Won").Sum(o => o.Amount)
        });
    }

    [Authorize(Roles = "Admin,Manager")]
    [HttpGet("user-activity")]
    public async Task<IActionResult> UserActivityReport()
    {
        var logs = await _db.AuditLogs
            .Include(a => a.User)
            .Where(a => a.UserId != null)
            .ToListAsync();

        var summary = logs
            .GroupBy(a => new { a.UserId, Name = a.User?.FullName ?? "Unknown", Email = a.User?.Email ?? "-" })
            .Select(g => new
            {
                g.Key.Name,
                g.Key.Email,
                TotalActions = g.Count(),
                Logins = g.Count(x => x.Action == "Login"),
                Creates = g.Count(x => x.Action == "Create"),
                Updates = g.Count(x => x.Action == "Update"),
                Deletes = g.Count(x => x.Action == "Delete"),
                LastActivity = g.Max(x => x.CreatedDate)
            })
            .OrderByDescending(x => x.TotalActions)
            .ToList();

        return Ok(summary);
    }
}