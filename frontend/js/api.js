const API_BASE = "http://localhost:5076";

async function apiRequest(path, method = "GET", body = null) {
    const options = {
        method: method,
        credentials: "include",
        headers: {}
    };

    if (body !== null) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }

    let response;
    try {
        response = await fetch(API_BASE + path, options);
    } catch (err) {
        throw new Error("Cannot reach backend server on " + API_BASE + ". Make sure 'dotnet run' is active.");
    }

    let data = null;
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
        data = await response.json();
    }

    if (!response.ok) {
        if (response.status === 401 && !window.location.pathname.endsWith("login.html") && !window.location.pathname.endsWith("register.html")) {
            window.location.href = "login.html";
            throw new Error("Session expired. Please sign in again.");
        }

        const msg = extractErrorMessage(data, response.status);
        const error = new Error(msg);
        error.status = response.status;
        error.details = data;
        throw error;
    }

    return data;
}

function extractErrorMessage(data, status) {
    if (!data) {
        if (status === 403) return "You do not have permission to perform this action.";
        if (status === 404) return "Requested record was not found.";
        return "Request failed with status " + status + ".";
    }

    if (Array.isArray(data.errors) && data.errors.length > 0) {
        return data.errors.join(" ");
    }

    if (data.errors && typeof data.errors === "object") {
        const messages = [];
        for (const key in data.errors) {
            if (Array.isArray(data.errors[key])) {
                messages.push(...data.errors[key]);
            }
        }
        if (messages.length > 0) {
            return messages.join(" ");
        }
    }

    if (data.message) {
        return data.message;
    }

    return "Request failed with status " + status + ".";
}

function showAlert(message, type = "success") {
    let container = document.getElementById("alertContainer");
    if (!container) {
        container = document.createElement("div");
        container.id = "alertContainer";
        container.className = "alert-container";
        document.body.appendChild(container);
    }

    const alertDiv = document.createElement("div");
    alertDiv.className = `alert alert-${type} alert-dismissible fade show shadow-sm`;
    alertDiv.role = "alert";
    alertDiv.innerHTML = `
        <div>${escapeHtml(message)}</div>
        <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
    `;
    container.appendChild(alertDiv);

    setTimeout(() => {
        alertDiv.remove();
    }, 4500);
}

function escapeHtml(text) {
    if (text === null || text === undefined) return "";
    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatCurrency(amount) {
    const num = Number(amount || 0);
    return "₹" + num.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function formatDate(isoString) {
    if (!isoString) return "-";
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return "-";
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatDateTime(isoString) {
    if (!isoString) return "-";
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return "-";
    return d.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function toInputDate(isoString) {
    if (!isoString) return "";
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return "";
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
}

function todayInputDate() {
    return toInputDate(new Date().toISOString());
}

async function initAuthenticatedPage(activePage, allowedRoles = null) {
    let user;
    try {
        user = await apiRequest("/api/auth/me");
    } catch {
        window.location.href = "login.html";
        return null;
    }

    if (allowedRoles && !allowedRoles.includes(user.role)) {
        showAlert("Access denied for your role.", "danger");
        setTimeout(() => {
            window.location.href = "dashboard.html";
        }, 1000);
        return null;
    }

    window.currentUser = user;
    renderSidebar(activePage, user);
    renderTopbar(user);
    return user;
}

function renderSidebar(activePage, user) {
    const sidebar = document.getElementById("sidebar");
    if (!sidebar) return;

    const links = [
        { id: "dashboard", label: "Dashboard", href: "dashboard.html", section: "Core CRM" },
        { id: "customers", label: "Customers", href: "customers.html" },
        { id: "leads", label: "Leads", href: "leads.html" },
        { id: "opportunities", label: "Opportunities", href: "opportunities.html" },
        { id: "followups", label: "Follow-Ups", href: "followups.html" },
        { id: "activities", label: "Activities", href: "activities.html" },
        { id: "reports", label: "Reports", href: "reports.html", section: "Analytics" }
    ];

    if (user.role === "Admin") {
        links.push(
            { id: "users", label: "User & Role Management", href: "users.html", section: "Administration" },
            { id: "auditlogs", label: "Audit Logs", href: "auditlogs.html" }
        );
    }

    let html = `<div class="brand">AcxiomCRM</div><nav class="nav flex-column flex-grow-1 pb-3">`;

    for (let i = 0; i < links.length; i++) {
        const item = links[i];
        if (item.section) {
            html += `<div class="nav-section">${item.section}</div>`;
        }
        const activeClass = item.id === activePage ? "active" : "";
        html += `<a class="nav-link ${activeClass}" href="${item.href}">${item.label}</a>`;
    }

    html += `</nav>`;
    sidebar.innerHTML = html;
}

function renderTopbar(user) {
    const userBadge = document.getElementById("topbarUser");
    if (userBadge) {
        userBadge.innerHTML = `
            <span class="me-3 text-muted small">
                <strong>${escapeHtml(user.fullName)}</strong>
                <span class="badge bg-primary ms-1">${escapeHtml(user.role)}</span>
            </span>
            <button id="logoutBtn" class="btn btn-outline-danger btn-sm">Logout</button>
        `;

        const logoutBtn = document.getElementById("logoutBtn");
        logoutBtn.addEventListener("click", async () => {
            try {
                await apiRequest("/api/auth/logout", "POST");
            } catch {
                // Ignore network errors on logout and force redirect
            }
            window.location.href = "login.html";
        });
    }
}