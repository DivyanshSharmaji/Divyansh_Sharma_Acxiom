using AcxiomCRM.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace AcxiomCRM.Api.Services;

public class CodeGeneratorService : ICodeGeneratorService
{
    private readonly ApplicationDbContext _db;

    public CodeGeneratorService(ApplicationDbContext db)
    {
        _db = db;
    }

    public async Task<string> NextCustomerCodeAsync()
    {
        int lastId = await _db.Customers
            .OrderByDescending(c => c.CustomerId)
            .Select(c => c.CustomerId)
            .FirstOrDefaultAsync();

        return $"CUST-{(lastId + 1):D4}";
    }

    public async Task<string> NextLeadCodeAsync()
    {
        int lastId = await _db.Leads
            .OrderByDescending(l => l.LeadId)
            .Select(l => l.LeadId)
            .FirstOrDefaultAsync();

        return $"LEAD-{(lastId + 1):D4}";
    }
}