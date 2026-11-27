let customerModal = null;
let detailsModal = null;
let customerList = [];

document.addEventListener("DOMContentLoaded", async () => {
    const user = await initAuthenticatedPage("customers");
    if (!user) return;

    customerModal = new bootstrap.Modal(document.getElementById("customerModal"));
    detailsModal = new bootstrap.Modal(document.getElementById("customerDetailsModal"));

    await loadAssignees();
    await loadCustomers();

    document.getElementById("addCustomerBtn").addEventListener("click", openCreateModal);
    document.getElementById("searchBtn").addEventListener("click", loadCustomers);
    document.getElementById("resetBtn").addEventListener("click", () => {
        document.getElementById("searchInput").value = "";
        document.getElementById("statusFilter").value = "";
        loadCustomers();
    });
    document.getElementById("searchInput").addEventListener("keydown", (e) => {
        if (e.key === "Enter") loadCustomers();
    });
    document.getElementById("customerForm").addEventListener("submit", handleSaveCustomer);
});

async function loadAssignees() {
    try {
        const users = await apiRequest("/api/auth/assignees");
        const select = document.getElementById("assignedTo");
        let options = "";

        for (let i = 0; i < users.length; i++) {
            const u = users[i];
            options += `<option value="${escapeHtml(u.id)}">${escapeHtml(u.fullName)} (${escapeHtml(u.email)})</option>`;
        }
        select.innerHTML = options;

        if (window.currentUser.role === "SalesExecutive") {
            select.value = window.currentUser.id;
            select.disabled = true;
        }
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

async function loadCustomers() {
    const search = document.getElementById("searchInput").value.trim();
    const status = document.getElementById("statusFilter").value;

    const params = new URLSearchParams();
    if (search) params.append("search", search);
    if (status) params.append("status", status);

    const query = params.toString() ? "?" + params.toString() : "";

    try {
        customerList = await apiRequest("/api/customers" + query);
        renderCustomersTable();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

function renderCustomersTable() {
    const tbody = document.getElementById("customersTableBody");
    if (customerList.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted py-4">No customers found.</td></tr>`;
        return;
    }

    let html = "";
    for (let i = 0; i < customerList.length; i++) {
        const c = customerList[i];
        const statusBadge = c.status === "Active"
            ? `<span class="badge bg-success">Active</span>`
            : `<span class="badge bg-secondary">Inactive</span>`;

        html += `
            <tr>
                <td><span class="fw-semibold">${escapeHtml(c.customerCode)}</span></td>
                <td>${escapeHtml(c.customerName)}</td>
                <td>${escapeHtml(c.companyName || "-")}</td>
                <td>${escapeHtml(c.email)}</td>
                <td>${escapeHtml(c.phone)}</td>
                <td>${statusBadge}</td>
                <td>${escapeHtml(c.assignedToName)}</td>
                <td class="text-end text-nowrap">
                    <button class="btn btn-sm btn-outline-info me-1" onclick="viewCustomer(${c.customerId})">View</button>
                    <button class="btn btn-sm btn-outline-primary me-1" onclick="editCustomer(${c.customerId})">Edit</button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deactivateCustomer(${c.customerId}, '${escapeHtml(c.customerName)}')">Deactivate</button>
                </td>
            </tr>
        `;
    }
    tbody.innerHTML = html;
}

function openCreateModal() {
    const form = document.getElementById("customerForm");
    form.reset();
    clearFormErrors(form);

    document.getElementById("customerId").value = "";
    document.getElementById("customerModalTitle").textContent = "Add Customer";
    document.getElementById("status").value = "Active";
    if (window.currentUser) {
        document.getElementById("assignedTo").value = window.currentUser.id;
    }
    customerModal.show();
}

function editCustomer(id) {
    let customer = null;
    for (let i = 0; i < customerList.length; i++) {
        if (customerList[i].customerId === id) {
            customer = customerList[i];
            break;
        }
    }
    if (!customer) return;

    const form = document.getElementById("customerForm");
    clearFormErrors(form);

    document.getElementById("customerId").value = customer.customerId;
    document.getElementById("customerModalTitle").textContent = `Edit Customer (${customer.customerCode})`;
    document.getElementById("customerName").value = customer.customerName || "";
    document.getElementById("companyName").value = customer.companyName || "";
    document.getElementById("email").value = customer.email || "";
    document.getElementById("phone").value = customer.phone || "";
    document.getElementById("address").value = customer.address || "";
    document.getElementById("city").value = customer.city || "";
    document.getElementById("state").value = customer.state || "";
    document.getElementById("status").value = customer.status || "Active";
    document.getElementById("assignedTo").value = customer.assignedTo || "";
    document.getElementById("notes").value = customer.notes || "";

    customerModal.show();
}

async function handleSaveCustomer(e) {
    e.preventDefault();
    const form = e.target;
    clearFormErrors(form);

    const id = document.getElementById("customerId").value;
    const customerName = document.getElementById("customerName").value.trim();
    const email = document.getElementById("email").value.trim();
    const phone = document.getElementById("phone").value.trim();

    let isValid = true;
    if (!customerName) {
        isValid = setFieldError("customerName", "Customer Name is required.");
    } else if (customerName.length > 120) {
        isValid = setFieldError("customerName", "Customer Name cannot exceed 120 characters.");
    }

    if (!email) {
        isValid = setFieldError("email", "Email is required.");
    } else if (!isValidEmail(email)) {
        isValid = setFieldError("email", "Enter a valid email address.");
    }

    if (!phone) {
        isValid = setFieldError("phone", "Phone number is required.");
    } else if (!isValidPhone(phone)) {
        isValid = setFieldError("phone", "Enter a valid 10-digit phone number.");
    }

    if (!isValid) return;

    const payload = {
        customerName,
        companyName: document.getElementById("companyName").value.trim() || null,
        email,
        phone,
        address: document.getElementById("address").value.trim() || null,
        city: document.getElementById("city").value.trim() || null,
        state: document.getElementById("state").value.trim() || null,
        status: document.getElementById("status").value,
        assignedTo: document.getElementById("assignedTo").value || null,
        notes: document.getElementById("notes").value.trim() || null
    };

    const btn = document.getElementById("saveCustomerBtn");
    btn.disabled = true;

    try {
        if (id) {
            await apiRequest(`/api/customers/${id}`, "PUT", payload);
            showAlert("Customer updated successfully.", "success");
        } else {
            await apiRequest("/api/customers", "POST", payload);
            showAlert("Customer created successfully.", "success");
        }
        customerModal.hide();
        await loadCustomers();
    } catch (err) {
        showAlert(err.message, "danger");
    } finally {
        btn.disabled = false;
    }
}

async function viewCustomer(id) {
    try {
        const c = await apiRequest(`/api/customers/${id}`);
        const opps = c.opportunities || [];
        const followUps = c.followUps || [];
        const activities = c.activities || [];

        let oppsHtml = `<p class="text-muted small mb-0">No opportunities linked.</p>`;
        if (opps.length > 0) {
            oppsHtml = `<ul class="list-group list-group-flush small">`;
            for (let i = 0; i < opps.length; i++) {
                const o = opps[i];
                oppsHtml += `<li class="list-group-item px-0 d-flex justify-content-between">
                    <span>${escapeHtml(o.opportunityName)} (${escapeHtml(o.stage)})</span>
                    <strong>${formatCurrency(o.amount)}</strong>
                </li>`;
            }
            oppsHtml += `</ul>`;
        }

        let followUpsHtml = `<p class="text-muted small mb-0">No follow-ups recorded.</p>`;
        if (followUps.length > 0) {
            followUpsHtml = `<ul class="list-group list-group-flush small">`;
            for (let i = 0; i < followUps.length; i++) {
                const f = followUps[i];
                followUpsHtml += `<li class="list-group-item px-0 d-flex justify-content-between">
                    <span>${escapeHtml(f.subject)} (${escapeHtml(f.followUpType)})</span>
                    <span>${formatDate(f.followUpDate)} - <strong>${escapeHtml(f.status)}</strong></span>
                </li>`;
            }
            followUpsHtml += `</ul>`;
        }

        let activitiesHtml = `<p class="text-muted small mb-0">No activities logged.</p>`;
        if (activities.length > 0) {
            activitiesHtml = `<ul class="list-group list-group-flush small">`;
            for (let i = 0; i < activities.length; i++) {
                const a = activities[i];
                activitiesHtml += `<li class="list-group-item px-0 d-flex justify-content-between">
                    <span><strong>${escapeHtml(a.activityType)}:</strong> ${escapeHtml(a.subject)}</span>
                    <span>${formatDate(a.activityDate)}</span>
                </li>`;
            }
            activitiesHtml += `</ul>`;
        }

        const locationParts = [c.address, c.city, c.state].filter(Boolean).join(", ");

        document.getElementById("customerDetailsBody").innerHTML = `
            <div class="row g-2 mb-3 small">
                <div class="col-md-6"><strong>Code:</strong> ${escapeHtml(c.customerCode)}</div>
                <div class="col-md-6"><strong>Status:</strong> ${escapeHtml(c.status)}</div>
                <div class="col-md-6"><strong>Name:</strong> ${escapeHtml(c.customerName)}</div>
                <div class="col-md-6"><strong>Company:</strong> ${escapeHtml(c.companyName || "-")}</div>
                <div class="col-md-6"><strong>Email:</strong> ${escapeHtml(c.email)}</div>
                <div class="col-md-6"><strong>Phone:</strong> ${escapeHtml(c.phone)}</div>
                <div class="col-md-6"><strong>Location:</strong> ${escapeHtml(locationParts || "-")}</div>
                <div class="col-md-6"><strong>Assigned To:</strong> ${escapeHtml(c.assignedToName)}</div>
                <div class="col-12"><strong>Notes:</strong> ${escapeHtml(c.notes || "-")}</div>
            </div>
            <hr>
            <h6 class="fw-semibold">Opportunities</h6>
            ${oppsHtml}
            <hr>
            <h6 class="fw-semibold">Follow-Ups</h6>
            ${followUpsHtml}
            <hr>
            <h6 class="fw-semibold">Activity History</h6>
            ${activitiesHtml}
        `;
        detailsModal.show();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}

async function deactivateCustomer(id, name) {
    if (!confirm(`Deactivate customer "${name}"?`)) return;

    try {
        await apiRequest(`/api/customers/${id}`, "DELETE");
        showAlert("Customer deactivated.", "warning");
        await loadCustomers();
    } catch (err) {
        showAlert(err.message, "danger");
    }
}