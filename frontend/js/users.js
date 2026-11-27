let createUserModal = null;
let editUserModal = null;
let resetPassModal = null;
let userList = [];

document.addEventListener("DOMContentLoaded", async () => {
    const user = await initAuthenticatedPage("users", ["Admin"]);
    if (!user) return;

    createUserModal = new bootstrap.Modal(document.getElementById("createUserModal"));
    editUserModal = new bootstrap.Modal(document.getElementById("editUserModal"));
    resetPassModal = new bootstrap.Modal(document.getElementById("resetPassModal"));

    await loadUsers();

    document.getElementById("addUserBtn").addEventListener("click", () => {
        const form = document.getElementById("createUserForm");
        form.reset();
        clearFormErrors(form);
        document.getElementById("newIsActive").checked = true;
        createUserModal.show();
    });

    document.getElementById("searchBtn").addEventListener("click", loadUsers);
    document.getElementById("resetBtn").addEventListener("click", () => {
        document.getElementById("searchInput").value = "";
        document.getElementById("roleFilter").value = "";
        loadUsers();
    });
    document.getElementById("searchInput").addEventListener("keydown", (e) => {
        if (e.key === "Enter") loadUsers();
    });

    document.getElementById("createUserForm").addEventListener("submit", handleCreateUser);
    document.getElementById("editUserForm").addEventListener("submit", handleEditUser);
    document.getElementById("resetPassForm").addEventListener("submit", handleResetPassword);
});

async function loadUsers() {
    const search = document.getElementById("searchInput").value.trim();
    const role = document.getElementById("roleFilter").value;

    const params = new URLSearchParams();
    if (search) params.append("search", search);
    if (role) params.append("role", role);

    const query = params.toString() ? "?" + params.toString() : "";

    try {
        userList = await apiRequest("/api/users" + query);
        renderUsersTable();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

function getRoleBadge(role) {
    if (role === "Admin") return `<span class="badge bg-danger">Admin</span>`;
    if (role === "Manager") return `<span class="badge bg-primary">Manager</span>`;
    return `<span class="badge bg-info text-dark">SalesExecutive</span>`;
}

function renderUsersTable() {
    const tbody = document.getElementById("usersTableBody");
    if (userList.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-4">No users found.</td></tr>`;
        return;
    }

    let html = "";
    for (let i = 0; i < userList.length; i++) {
        const u = userList[i];
        const statusBadge = u.isActive
            ? `<span class="badge bg-success">Active</span>`
            : `<span class="badge bg-secondary">Inactive</span>`;

        const lockBadge = u.isLockedOut
            ? `<span class="badge bg-danger">Locked</span> <span class="small text-muted">(${u.accessFailedCount} failed)</span>`
            : `<span class="badge bg-light text-dark border">Normal</span> <span class="small text-muted">(${u.accessFailedCount} failed)</span>`;

        html += `
            <tr>
                <td class="fw-semibold">${escapeHtml(u.fullName)}</td>
                <td>${escapeHtml(u.email)}</td>
                <td>${getRoleBadge(u.role)}</td>
                <td>${statusBadge}</td>
                <td>${lockBadge}</td>
                <td>${formatDate(u.createdDate)}</td>
                <td class="text-end text-nowrap">
                    ${u.isLockedOut ? `<button class="btn btn-sm btn-warning me-1" onclick="unlockUser('${escapeHtml(u.id)}', '${escapeHtml(u.email)}')">Unlock</button>` : ""}
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="openEditUser('${escapeHtml(u.id)}')">Edit</button>
                    <button class="btn btn-sm btn-outline-secondary" onclick="openResetPassword('${escapeHtml(u.id)}', '${escapeHtml(u.email)}')">Reset Password</button>
                </td>
            </tr>
        `;
    }
    tbody.innerHTML = html;
}

async function handleCreateUser(e) {
    e.preventDefault();
    const form = e.target;
    clearFormErrors(form);

    const fullName = document.getElementById("newFullName").value.trim();
    const email = document.getElementById("newEmail").value.trim();
    const password = document.getElementById("newPassword").value;
    const role = document.getElementById("newRole").value;
    const isActive = document.getElementById("newIsActive").checked;

    let isValid = true;
    if (!fullName) {
        isValid = setFieldError("newFullName", "Full Name is required.");
    }
    if (!email || !isValidEmail(email)) {
        isValid = setFieldError("newEmail", "Enter a valid email address.");
    }
    if (!isStrongPassword(password)) {
        isValid = setFieldError(
            "newPassword",
            "Password must be 8+ chars with uppercase, lowercase, number, and special character."
        );
    }

    if (!isValid) return;

    const btn = document.getElementById("createUserBtn");
    btn.disabled = true;

    try {
        await apiRequest("/api/users", "POST", { fullName, email, password, role, isActive });
        showAlert("User created successfully.", "success");
        createUserModal.hide();
        await loadUsers();
    } catch (err) {
        showAlert(err.message, "danger");
    } finally {
        btn.disabled = false;
    }
}

function openEditUser(id) {
    let target = null;
    for (let i = 0; i < userList.length; i++) {
        if (userList[i].id === id) {
            target = userList[i];
            break;
        }
    }
    if (!target) return;

    const form = document.getElementById("editUserForm");
    clearFormErrors(form);

    document.getElementById("editUserId").value = target.id;
    document.getElementById("editUserEmail").value = target.email;
    document.getElementById("editFullName").value = target.fullName;
    document.getElementById("editRole").value = target.role;
    document.getElementById("editIsActive").checked = target.isActive;

    editUserModal.show();
}

async function handleEditUser(e) {
    e.preventDefault();
    const form = e.target;
    clearFormErrors(form);

    const id = document.getElementById("editUserId").value;
    const fullName = document.getElementById("editFullName").value.trim();
    const role = document.getElementById("editRole").value;
    const isActive = document.getElementById("editIsActive").checked;

    if (!fullName) {
        setFieldError("editFullName", "Full Name is required.");
        return;
    }

    const btn = document.getElementById("saveEditUserBtn");
    btn.disabled = true;

    try {
        await apiRequest(`/api/users/${id}`, "PUT", { fullName, role, isActive });
        showAlert("User updated successfully.", "success");
        editUserModal.hide();
        await loadUsers();
    } catch (err) {
        showAlert(err.message, "danger");
    } finally {
        btn.disabled = false;
    }
}

function openResetPassword(id, email) {
    const form = document.getElementById("resetPassForm");
    form.reset();
    clearFormErrors(form);

    document.getElementById("resetUserId").value = id;
    document.getElementById("resetUserLabel").textContent = `Setting a new password for ${email}`;
    resetPassModal.show();
}

async function handleResetPassword(e) {
    e.preventDefault();
    const form = e.target;
    clearFormErrors(form);

    const id = document.getElementById("resetUserId").value;
    const newPassword = document.getElementById("resetNewPassword").value;
    const confirmPassword = document.getElementById("resetConfirmPassword").value;

    let isValid = true;
    if (!isStrongPassword(newPassword)) {
        isValid = setFieldError(
            "resetNewPassword",
            "Password must be 8+ chars with uppercase, lowercase, number, and special character."
        );
    }
    if (newPassword !== confirmPassword) {
        isValid = setFieldError("resetConfirmPassword", "Passwords do not match.");
    }

    if (!isValid) return;

    const btn = document.getElementById("confirmResetBtn");
    btn.disabled = true;

    try {
        await apiRequest(`/api/users/${id}/reset-password`, "POST", { newPassword });
        showAlert("Password reset successfully.", "success");
        resetPassModal.hide();
    } catch (err) {
        showAlert(err.message, "danger");
    } finally {
        btn.disabled = false;
    }
}

async function unlockUser(id, email) {
    if (!confirm(`Unlock account for ${email}?`)) return;

    try {
        await apiRequest(`/api/users/${id}/unlock`, "POST");
        showAlert("Account unlocked.", "success");
        await loadUsers();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}