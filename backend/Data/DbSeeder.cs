using AcxiomCRM.Api.Models;
using Microsoft.AspNetCore.Identity;

namespace AcxiomCRM.Api.Data;

public static class DbSeeder
{
    public static async Task SeedAsync(IServiceProvider services)
    {
        var roleManager = services.GetRequiredService<RoleManager<IdentityRole>>();
        var userManager = services.GetRequiredService<UserManager<ApplicationUser>>();

        string[] roles = { "Admin", "Manager", "SalesExecutive" };

        foreach (var roleName in roles)
        {
            if (!await roleManager.RoleExistsAsync(roleName))
            {
                await roleManager.CreateAsync(new IdentityRole(roleName));
            }
        }

        await CreateUserIfMissing(userManager, "System Admin", "admin@acxiom.com", "Admin@123", "Admin");
        await CreateUserIfMissing(userManager, "Sales Manager", "manager@acxiom.com", "Manager@123", "Manager");
        await CreateUserIfMissing(userManager, "Rahul Sales", "sales@acxiom.com", "Sales@123", "SalesExecutive");
    }

    private static async Task CreateUserIfMissing(
        UserManager<ApplicationUser> userManager,
        string fullName,
        string email,
        string password,
        string role)
    {
        var existing = await userManager.FindByEmailAsync(email);
        if (existing != null)
        {
            return;
        }

        var user = new ApplicationUser
        {
            FullName = fullName,
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            IsActive = true,
            CreatedDate = DateTime.UtcNow
        };

        var result = await userManager.CreateAsync(user, password);
        if (result.Succeeded)
        {
            await userManager.AddToRoleAsync(user, role);
        }
    }
}