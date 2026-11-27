namespace AcxiomCRM.Api.Services;

public interface IAuditService
{
    Task LogAsync(
        string? userId,
        string action,
        string entityName,
        string? recordId,
        object? oldValue = null,
        object? newValue = null);
}