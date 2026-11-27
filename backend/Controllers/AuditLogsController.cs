using AcxiomCRM.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AcxiomCRM.Api.Controllers;

[Authorize(Roles = "Admin")]
[ApiController]
[Route("api/[controller]")]
public class AuditLogsController : ControllerBase
{
    private readonly ApplicationDbContext _db;

    public AuditLogsController(ApplicationDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll(
        [FromQuery] string? userId,
        [FromQuery] string? module,
        [FromQuery] string? actionName,
        [FromQuery] DateTime? from,
        [FromQuery] DateTime? to)
    {
        var query = _db.AuditLogs
            .Include(a => a.User)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(userId))
        {
            query = query.Where(a => a.UserId == userId);
        }

        if (!string.IsNullOrWhiteSpace(module))
        {
            query = query.Where(a => a.EntityName == module);
        }

        if (!string.IsNullOrWhiteSpace(actionName))
        {
            query = query.Where(a => a.Action == actionName);
        }

        if (from.HasValue)
        {
            query = query.Where(a => a.CreatedDate >= from.Value.Date);
        }

        if (to.HasValue)
        {
            var end = to.Value.Date.AddDays(1).AddTicks(-1);
            query = query.Where(a => a.CreatedDate <= end);
        }

        var logs = await query
            .OrderByDescending(a => a.CreatedDate)
            .Take(200)
            .Select(a => new
            {
                a.AuditLogId,
                a.UserId,
                UserName = a.User != null ? a.User.FullName : "System / Anonymous",
                UserEmail = a.User != null ? a.User.Email : "-",
                a.Action,
                Module = a.EntityName,
                a.RecordId,
                a.OldValue,
                a.NewValue,
                a.CreatedDate,
                a.IpAddress
            })
            .ToListAsync();

        return Ok(logs);
    }
}