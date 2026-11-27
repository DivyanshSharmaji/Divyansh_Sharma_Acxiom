using System.Text.Json;
using AcxiomCRM.Api.Data;
using AcxiomCRM.Api.Models;

namespace AcxiomCRM.Api.Services;

public class AuditService : IAuditService
{
    private readonly ApplicationDbContext _db;
    private readonly IHttpContextAccessor _httpContextAccessor;

    public AuditService(ApplicationDbContext db, IHttpContextAccessor httpContextAccessor)
    {
        _db = db;
        _httpContextAccessor = httpContextAccessor;
    }

    public async Task LogAsync(
        string? userId,
        string action,
        string entityName,
        string? recordId,
        object? oldValue = null,
        object? newValue = null)
    {
        var ipAddress = _httpContextAccessor.HttpContext?.Connection.RemoteIpAddress?.ToString();

        var entry = new AuditLog
        {
            UserId = userId,
            Action = action,
            EntityName = entityName,
            RecordId = recordId,
            OldValue = oldValue == null ? null : JsonSerializer.Serialize(oldValue),
            NewValue = newValue == null ? null : JsonSerializer.Serialize(newValue),
            CreatedDate = DateTime.UtcNow,
            IpAddress = ipAddress
        };

        _db.AuditLogs.Add(entry);
        await _db.SaveChangesAsync();
    }
}