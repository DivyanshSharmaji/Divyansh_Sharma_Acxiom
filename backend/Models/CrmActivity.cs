using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace AcxiomCRM.Api.Models;

[Table("Activities")]
public class CrmActivity
{
    [Key]
    public int ActivityId { get; set; }

    [Required]
    [MaxLength(30)]
    public string ActivityType { get; set; } = "Call";

    [Required]
    [MaxLength(150)]
    public string Subject { get; set; } = string.Empty;

    [MaxLength(1000)]
    public string? Description { get; set; }

    [Required]
    public DateTime ActivityDate { get; set; } = DateTime.UtcNow;

    public int? CustomerId { get; set; }

    public int? LeadId { get; set; }

    [Required]
    [MaxLength(20)]
    public string Status { get; set; } = "Completed";

    [Required]
    public string AssignedTo { get; set; } = string.Empty;

    [ForeignKey(nameof(CustomerId))]
    public Customer? Customer { get; set; }

    [ForeignKey(nameof(LeadId))]
    public Lead? Lead { get; set; }

    [ForeignKey(nameof(AssignedTo))]
    public ApplicationUser? AssignedToUser { get; set; }
}