namespace AcxiomCRM.Api.Services;

public interface ICodeGeneratorService
{
    Task<string> NextCustomerCodeAsync();
    Task<string> NextLeadCodeAsync();
}