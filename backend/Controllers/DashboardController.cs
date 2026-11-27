using System.Globalization;
using System.Security.Claims;
using AcxiomCRM.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AcxiomCRM.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public class DashboardController : ControllerBase
{
    private readonly ApplicationDbContext _db;

    public DashboardController(ApplicationDbContext db)
    {
        _db = db;
    }

    private string CurrentUserId => User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;
    private bool IsAdmin => User.IsInRole("Admin");
    private bool IsSalesExecutive => User.IsInRole("SalesExecutive") && !User.IsInRole("Admin") && !User.IsInRole("Manager");

    [HttpGet]
    public async Task<IActionResult> GetDashboard(
        [FromQuery] string? range,
        [FromQuery] DateTime? from,
        [FromQuery] DateTime? to)
    {
        DateTime? startDate = null;
        DateTime? endDate = null;
        var today = DateTime.Today;

        switch ((range ?? "all").ToLower())
        {
            case "today":
                startDate = today;
                endDate = today.AddDays(1).AddTicks(-1);
                break;
            case "week":
                startDate = today.AddDays(-6);
                endDate = today.AddDays(1).AddTicks(-1);
                break;
            case "month":
                startDate = new DateTime(today.Year, today.Month, 1);
                endDate = today.AddDays(1).AddTicks(-1);
                break;
            case "custom":
                startDate = from?.Date;
                endDate = to?.Date.AddDays(1).AddTicks(-1);
                break;
        }

        var customersQuery = _db.Customers.AsQueryable();
        var leadsQuery = _db.Leads.AsQueryable();
        var oppsQuery = _db.Opportunities.AsQueryable();
        var followUpsQuery = _db.FollowUps.Include(f => f.Customer).Include(f => f.Lead).AsQueryable();

        if (IsSalesExecutive)
        {
            customersQuery = customersQuery.Where(c => c.AssignedTo == CurrentUserId);
            leadsQuery = leadsQuery.Where(l => l.AssignedTo == CurrentUserId);
            oppsQuery = oppsQuery.Where(o => o.AssignedTo == CurrentUserId);
            followUpsQuery = followUpsQuery.Where(f => f.AssignedTo == CurrentUserId);
        }

        if (startDate.HasValue)
        {
            customersQuery = customersQuery.Where(c => c.CreatedDate >= startDate.Value);
            leadsQuery = leadsQuery.Where(l => l.CreatedDate >= startDate.Value);
            oppsQuery = oppsQuery.Where(o => o.CreatedDate >= startDate.Value);
        }

        if (endDate.HasValue)
        {
            customersQuery = customersQuery.Where(c => c.CreatedDate <= endDate.Value);
            leadsQuery = leadsQuery.Where(l => l.CreatedDate <= endDate.Value);
            oppsQuery = oppsQuery.Where(o => o.CreatedDate <= endDate.Value);
        }

        var customersCount = await customersQuery.CountAsync();
        var leads = await leadsQuery.Select(l => new { l.Status }).ToListAsync();
        var opps = await oppsQuery.Select(o => new
        {
            o.Stage,
            o.Status,
            o.Amount,
            o.Probability,
            o.ExpectedCloseDate,
            o.CreatedDate
        }).ToListAsync();

        var pendingFollowUpsCount = await followUpsQuery.CountAsync(f => f.Status == "Planned");
        var upcomingFollowUps = await followUpsQuery
            .Where(f => f.Status == "Planned")
            .OrderBy(f => f.FollowUpDate)
            .Take(5)
            .Select(f => new
            {
                f.FollowUpId,
                f.Subject,
                f.FollowUpType,
                f.FollowUpDate,
                RelatedTo = f.Customer != null ? f.Customer.CustomerName : (f.Lead != null ? f.Lead.LeadName : "-"),
                IsOverdue = f.FollowUpDate.Date < today
            })
            .ToListAsync();

        int openLeads = leads.Count(l => l.Status != "Lost" && l.Status != "Converted" && l.Status != "Unqualified");
        int openOpps = opps.Count(o => o.Status == "Active");
        int wonOpps = opps.Count(o => o.Stage == "Won");
        int lostOpps = opps.Count(o => o.Stage == "Lost");
        decimal totalPipelineValue = opps.Where(o => o.Status == "Active").Sum(o => o.Amount);
        decimal weightedPipelineValue = opps.Where(o => o.Status == "Active")
            .Sum(o => Math.Round(o.Amount * o.Probability / 100m, 2));

        // 1. Lead Status Chart
        string[] leadStatuses = { "New", "Contacted", "Qualified", "Lost", "Converted" };
        var leadStatusCounts = leadStatuses
            .Select(s => leads.Count(l => l.Status == s))
            .ToArray();

        // 2. Opportunity Pipeline Chart
        string[] oppStages = { "Qualification", "Proposal", "Negotiation", "Won", "Lost" };
        var oppStageCounts = oppStages
            .Select(s => opps.Count(o => o.Stage == s))
            .ToArray();
        var oppStageAmounts = oppStages
            .Select(s => opps.Where(o => o.Stage == s).Sum(o => o.Amount))
            .ToArray();

        // 3. Monthly Sales Chart (Last 6 months)
        var monthLabels = new List<string>();
        var monthlyWonTotals = new List<decimal>();
        for (int i = 5; i >= 0; i--)
        {
            var m = new DateTime(today.Year, today.Month, 1).AddMonths(-i);
            monthLabels.Add(m.ToString("MMM yyyy", CultureInfo.InvariantCulture));
            decimal total = opps
                .Where(o => o.Stage == "Won" && o.ExpectedCloseDate.Year == m.Year && o.ExpectedCloseDate.Month == m.Month)
                .Sum(o => o.Amount);
            monthlyWonTotals.Add(total);
        }

        object? adminStats = null;
        if (IsAdmin)
        {
            adminStats = new
            {
                TotalUsers = await _db.Users.CountAsync(),
                ActiveUsers = await _db.Users.CountAsync(u => u.IsActive),
                LockedUsers = await _db.Users.CountAsync(u => u.LockoutEnd != null && u.LockoutEnd > DateTimeOffset.UtcNow),
                FailedLoginsLast24h = await _db.AuditLogs.CountAsync(a =>
                    a.Action == "FailedLogin" && a.CreatedDate >= DateTime.UtcNow.AddHours(-24))
            };
        }

        return Ok(new
        {
            Kpis = new
            {
                TotalCustomers = customersCount,
                TotalLeads = leads.Count,
                OpenLeads = openLeads,
                TotalOpportunities = opps.Count,
                OpenOpportunities = openOpps,
                WonOpportunities = wonOpps,
                LostOpportunities = lostOpps,
                TotalPipelineValue = totalPipelineValue,
                WeightedPipelineValue = weightedPipelineValue,
                PendingFollowUps = pendingFollowUpsCount
            },
            LeadStatusChart = new
            {
                Labels = leadStatuses,
                Data = leadStatusCounts
            },
            OpportunityPipelineChart = new
            {
                Labels = oppStages,
                Counts = oppStageCounts,
                Amounts = oppStageAmounts
            },
            MonthlySalesChart = new
            {
                Labels = monthLabels,
                Data = monthlyWonTotals
            },
            UpcomingFollowUps = upcomingFollowUps,
            AdminStats = adminStats
        });
    }
}