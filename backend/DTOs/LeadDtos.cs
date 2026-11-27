using System.ComponentModel.DataAnnotations;

namespace AcxiomCRM.Api.DTOs;

public class LeadSaveDto
{
    [Required(ErrorMessage = "Lead Name is required.")]
    [MaxLength(120, ErrorMessage = "Lead Name cannot exceed 120 characters.")]
    public string LeadName { get; set; } = string.Empty;

    [Required(ErrorMessage = "Email is required.")]
    [EmailAddress(ErrorMessage = "Enter a valid email address.")]
    [MaxLength(150)]
    public string Email { get; set; } = string.Empty;

    [Required(ErrorMessage = "Phone number is required.")]
    [RegularExpression(@"^\d{10}$", ErrorMessage = "Enter a valid 10-digit phone number.")]
    public string Phone { get; set; } = string.Empty;

    [MaxLength(150)]
    public string? CompanyName { get; set; }

    [Required(ErrorMessage = "Lead Source is required.")]
    [MaxLength(50)]
    public string Source { get; set; } = "Website";

    [Required(ErrorMessage = "Lead Status is required.")]
    [MaxLength(30)]
    public string Status { get; set; } = "New";

    [Required(ErrorMessage = "Priority is required.")]
    [RegularExpression("^(Low|Medium|High)$", ErrorMessage = "Priority must be Low, Medium, or High.")]
    public string Priority { get; set; } = "Medium";

    [Range(0, 999999999.99, ErrorMessage = "Expected Value must be 0 or greater.")]
    public decimal ExpectedValue { get; set; }

    [MaxLength(1000)]
    public string? Notes { get; set; }

    public string? AssignedTo { get; set; }
}

public class LeadConvertDto
{
    public bool CreateOpportunity { get; set; } = true;

    [MaxLength(150)]
    public string? OpportunityName { get; set; }

    public decimal? Amount { get; set; }

    [Range(0, 100, ErrorMessage = "Probability must be between 0 and 100.")]
    public int Probability { get; set; } = 30;

    public DateTime? ExpectedCloseDate { get; set; }
}

public class LeadResponseDto
{
    public int LeadId { get; set; }
    public string LeadCode { get; set; } = string.Empty;
    public string LeadName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string? CompanyName { get; set; }
    public string Source { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string Priority { get; set; } = string.Empty;
    public decimal ExpectedValue { get; set; }
    public string? Notes { get; set; }
    public DateTime CreatedDate { get; set; }
    public string AssignedTo { get; set; } = string.Empty;
    public string AssignedToName { get; set; } = string.Empty;
}
