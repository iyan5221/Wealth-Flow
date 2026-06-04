// --- Categories Configuration ---
const CATEGORIES = {
    income: ["Salary", "Freelance", "Investments", "Gifts", "Others"],
    expense: ["Food & Dining", "Rent & Housing", "Utilities", "Transportation", "Entertainment", "Shopping", "Healthcare", "Others"],
    savings: ["Emergency Fund", "Retirement", "Stock Market", "Real Estate", "Crypto", "Others"]
};

// --- App State ---
let state = {
    transactions: [],
    stats: {},
    currentSection: "dashboard",
    editingTransactionId: null,
    currentUser: null
};

// --- Chart Instances ---
let monthlyTrendChartInstance = null;
let expenseChartInstance = null;
let incomeChartInstance = null;

// --- DOM Elements ---
const authOverlay = document.getElementById("auth-overlay");
const appContainer = document.getElementById("app-container");
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const usernameDisplay = document.getElementById("username-display");
const btnLogout = document.getElementById("btn-logout");

const navDashboard = document.getElementById("nav-dashboard");
const navTransactionsList = document.getElementById("nav-transactions-list");
const navAnalytics = document.getElementById("nav-analytics");

const sectionDashboard = document.getElementById("section-dashboard");
const sectionTransactionsList = document.getElementById("section-transactions-list");
const sectionAnalytics = document.getElementById("section-analytics");

const viewTitle = document.getElementById("view-title");
const viewSubtitle = document.getElementById("view-subtitle");

const btnOpenAddModal = document.getElementById("btn-open-add-modal");
const btnCloseModal = document.getElementById("btn-close-modal");
const btnCancelModal = document.getElementById("btn-cancel-modal");
const transactionModal = document.getElementById("transaction-modal");
const transactionForm = document.getElementById("transaction-form");
const modalTitle = document.getElementById("modal-title");

const transId = document.getElementById("trans-id");
const transTitle = document.getElementById("trans-title");
const transAmount = document.getElementById("trans-amount");
const transDate = document.getElementById("trans-date");
const transType = document.getElementById("trans-type");
const transCategory = document.getElementById("trans-category");
const transDescription = document.getElementById("trans-description");

const toastContainer = document.getElementById("toast-container");

// --- Initialization ---
document.addEventListener("DOMContentLoaded", () => {
    // Set default date in modal form to today
    transDate.value = new Date().toISOString().split('T')[0];
    
    setupEventListeners();
    checkAuthSession();
});

// --- Event Listeners Setup ---
function setupEventListeners() {
    // Auth UI switching
    document.getElementById("switch-to-register").addEventListener("click", () => {
        loginForm.classList.add("hidden");
        registerForm.classList.remove("hidden");
        document.getElementById("auth-subtitle").innerText = "Create a secure account to track your wealth.";
    });
    
    document.getElementById("switch-to-login").addEventListener("click", () => {
        registerForm.classList.add("hidden");
        loginForm.classList.remove("hidden");
        document.getElementById("auth-subtitle").innerText = "Sign in to manage and track your wealth flow.";
    });

    // Auth Actions
    loginForm.addEventListener("submit", handleLoginSubmit);
    registerForm.addEventListener("submit", handleRegisterSubmit);
    btnLogout.addEventListener("click", handleLogout);

    // Dashboard Navigation
    navDashboard.addEventListener("click", () => switchSection("dashboard"));
    navTransactionsList.addEventListener("click", () => switchSection("transactions-list"));
    navAnalytics.addEventListener("click", () => switchSection("analytics"));
    document.getElementById("btn-view-all").addEventListener("click", () => switchSection("transactions-list"));

    // Modal Control
    btnOpenAddModal.addEventListener("click", () => openModal());
    btnCloseModal.addEventListener("click", closeModal);
    btnCancelModal.addEventListener("click", closeModal);
    
    // Modal Type Switch -> Update Category list
    transType.addEventListener("change", (e) => {
        populateFormCategories(e.target.value);
    });

    // Save Transaction
    transactionForm.addEventListener("submit", handleFormSubmit);

    // Filters & Search Toolbar
    document.getElementById("filter-search").addEventListener("input", debounce(applyFilters, 300));
    document.getElementById("filter-type").addEventListener("change", applyFilters);
    document.getElementById("filter-category").addEventListener("change", applyFilters);
    document.getElementById("filter-start-date").addEventListener("change", applyFilters);
    document.getElementById("filter-end-date").addEventListener("change", applyFilters);
    document.getElementById("btn-clear-filters").addEventListener("click", clearFilters);
}

// --- Session Verification ---
async function checkAuthSession() {
    try {
        const user = await apiRequest("/api/auth/me");
        if (user && user.username) {
            handleAuthSuccess(user);
        } else {
            handleAuthFailure();
        }
    } catch (e) {
        handleAuthFailure();
    }
}

function handleAuthSuccess(user) {
    state.currentUser = user;
    usernameDisplay.innerText = user.username;
    authOverlay.classList.remove("active");
    appContainer.classList.remove("hidden");
    
    // Default load dashboard
    switchSection("dashboard");
    populateFilterCategories();
}

function handleAuthFailure() {
    state.currentUser = null;
    appContainer.classList.add("hidden");
    authOverlay.classList.add("active");
    loginForm.reset();
    registerForm.reset();
}

// --- Client-side Password Hashing for DevTools Obfuscation ---
async function hashPasswordClient(password) {
    const msgBuffer = new TextEncoder().encode(password);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// --- Auth Submissions ---
async function handleLoginSubmit(e) {
    e.preventDefault();
    const username = document.getElementById("login-username").value.trim();
    const rawPassword = document.getElementById("login-password").value;
    const password = await hashPasswordClient(rawPassword);
    
    try {
        const result = await apiRequest("/api/auth/login", "POST", { username, password });
        showToast("Welcome back, " + username + "!");
        checkAuthSession();
    } catch (err) {
        // Error toast is shown by apiRequest
    }
}

async function handleRegisterSubmit(e) {
    e.preventDefault();
    const username = document.getElementById("register-username").value.trim();
    const rawPassword = document.getElementById("register-password").value;
    const password = await hashPasswordClient(rawPassword);
    
    try {
        await apiRequest("/api/auth/register", "POST", { username, password });
        showToast("Account created successfully! Please sign in.");
        
        // Auto navigate back to Login form
        registerForm.classList.add("hidden");
        loginForm.classList.remove("hidden");
        document.getElementById("auth-subtitle").innerText = "Sign in to manage and track your wealth flow.";
        document.getElementById("login-username").value = username;
        document.getElementById("login-password").value = "";
    } catch (err) {
        // Error toast shown by apiRequest
    }
}

async function handleLogout() {
    try {
        await apiRequest("/api/auth/logout", "POST");
        showToast("Logged out successfully");
        handleAuthFailure();
    } catch (e) {
        handleAuthFailure();
    }
}

// --- Section Switcher ---
function switchSection(section) {
    if (!state.currentUser) return; // Guard
    
    state.currentSection = section;
    
    // Update active nav button
    [navDashboard, navTransactionsList, navAnalytics].forEach(btn => btn.classList.remove("active"));
    // Update section visibility
    [sectionDashboard, sectionTransactionsList, sectionAnalytics].forEach(sec => sec.classList.add("hidden"));
    
    if (section === "dashboard") {
        navDashboard.classList.add("active");
        sectionDashboard.classList.remove("hidden");
        viewTitle.innerText = "Dashboard Overview";
        viewSubtitle.innerText = "Welcome back! Manage and track your wealth flow.";
        loadDashboardData();
    } else if (section === "transactions-list") {
        navTransactionsList.classList.add("active");
        sectionTransactionsList.classList.remove("hidden");
        viewTitle.innerText = "All Transactions";
        viewSubtitle.innerText = "Search, filter, and manage your entire financial records.";
        loadTransactionsList();
    } else if (section === "analytics") {
        navAnalytics.classList.add("active");
        sectionAnalytics.classList.remove("hidden");
        viewTitle.innerText = "Category Breakdowns";
        viewSubtitle.innerText = "Deep dive analysis of your spending and earning distribution.";
        loadAnalyticsData();
    }
}

// --- Formatters ---
function formatCurrency(value) {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD'
    }).format(value);
}

function formatDate(dateStr) {
    const options = { year: 'numeric', month: 'short', day: 'numeric' };
    return new Date(dateStr + "T00:00:00").toLocaleDateString('en-US', options);
}

// --- Notification Toast Helper ---
function showToast(message, type = "success") {
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    
    const icon = type === "success" 
        ? '<i class="fa-solid fa-circle-check"></i>' 
        : '<i class="fa-solid fa-circle-exclamation"></i>';
        
    toast.innerHTML = `${icon} <span>${message}</span>`;
    toastContainer.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = "slideIn 0.3s cubic-bezier(0.4, 0, 0.2, 1) reverse";
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

// --- Dynamic Form Categories Load ---
function populateFormCategories(type, selectedCategory = "") {
    transCategory.innerHTML = '<option value="" disabled selected>Select category</option>';
    if (!type || !CATEGORIES[type]) return;
    
    CATEGORIES[type].forEach(cat => {
        const opt = document.createElement("option");
        opt.value = cat;
        opt.innerText = cat;
        if (cat === selectedCategory) opt.selected = true;
        transCategory.appendChild(opt);
    });
}

function populateFilterCategories() {
    const filterCat = document.getElementById("filter-category");
    filterCat.innerHTML = '<option value="">All Categories</option>';
    
    const allCats = [...CATEGORIES.income, ...CATEGORIES.expense, ...CATEGORIES.savings];
    const uniqueCats = [...new Set(allCats)];
    
    uniqueCats.sort().forEach(cat => {
        const opt = document.createElement("option");
        opt.value = cat;
        opt.innerText = cat;
        filterCat.appendChild(opt);
    });
}

// --- API Service Calls ---
async function apiRequest(url, method = "GET", body = null) {
    const options = { method, headers: { "Content-Type": "application/json" } };
    if (body) options.body = JSON.stringify(body);
    
    try {
        const response = await fetch(url, options);
        if (response.status === 401 && url !== "/api/auth/me") {
            // Trigger auto logout on session expiry
            showToast("Session expired. Please sign in again.", "error");
            handleAuthFailure();
            throw new Error("Unauthorized");
        }
        if (response.status === 204) return null;
        if (!response.ok) {
            const err = await response.json();
            throw new Error(err.detail || "Something went wrong");
        }
        return await response.json();
    } catch (error) {
        if (error.message !== "Unauthorized") {
            showToast(error.message, "error");
        }
        console.error(error);
        throw error;
    }
}

// --- Load Data Routines ---
async function loadDashboardData() {
    try {
        const [transactions, stats] = await Promise.all([
            apiRequest("/api/transactions"),
            apiRequest("/api/stats")
        ]);
        
        state.transactions = transactions;
        state.stats = stats;
        
        updateKPICards();
        renderRecentTransactionsTable();
        renderDashboardCharts();
    } catch (e) {
        console.error("Dashboard failed to load", e);
    }
}

async function loadTransactionsList() {
    try {
        const params = getFilterParams();
        const url = `/api/transactions?${params}`;
        state.transactions = await apiRequest(url);
        renderFullTransactionsTable();
    } catch (e) {
        console.error("Transactions list failed to load", e);
    }
}

async function loadAnalyticsData() {
    try {
        state.stats = await apiRequest("/api/stats");
        renderAnalyticsCharts();
        renderDetailedExpenseBreakdown();
    } catch (e) {
        console.error("Analytics failed to load", e);
    }
}

// --- UI Rendering Helpers ---
function updateKPICards() {
    const stats = state.stats;
    const balanceEl = document.getElementById("kpi-balance");
    const incomeEl = document.getElementById("kpi-income");
    const expenseEl = document.getElementById("kpi-expense");
    const savingsEl = document.getElementById("kpi-savings");
    const savingsRateEl = document.getElementById("kpi-savings-rate");

    balanceEl.innerText = formatCurrency(stats.total_balance || 0);
    incomeEl.innerText = formatCurrency(stats.total_income || 0);
    expenseEl.innerText = formatCurrency(stats.total_expenses || 0);
    savingsEl.innerText = formatCurrency(stats.total_savings || 0);
    savingsRateEl.innerText = `Savings Rate: ${(stats.savings_rate || 0).toFixed(1)}%`;
    
    if (stats.total_balance < 0) {
        balanceEl.style.color = "var(--expense)";
    } else {
        balanceEl.style.color = "var(--text-primary)";
    }
}

function renderRecentTransactionsTable() {
    const tbody = document.getElementById("recent-transactions-body");
    tbody.innerHTML = "";
    
    const recents = state.transactions.slice(0, 5);
    
    if (recents.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="table-loading">No recent transactions. Add one to get started!</td></tr>';
        return;
    }
    
    recents.forEach(t => {
        const row = createTransactionRow(t, false);
        tbody.appendChild(row);
    });
}

function renderFullTransactionsTable() {
    const tbody = document.getElementById("all-transactions-body");
    tbody.innerHTML = "";
    
    if (state.transactions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="table-loading">No transactions found matching the filters.</td></tr>';
        return;
    }
    
    state.transactions.forEach(t => {
        const row = createTransactionRow(t, true);
        tbody.appendChild(row);
    });
}

function createTransactionRow(t, includeDescription = false) {
    const tr = document.createElement("tr");
    
    const typeBadge = `<span class="badge badge-${t.type}">${t.type}</span>`;
    const categoryTag = `<span class="category-tag">${t.category}</span>`;
    const amtClass = `amt-${t.type}`;
    const formattedAmt = (t.type === "expense" ? "-" : "+") + formatCurrency(t.amount);
    
    let descriptionCell = "";
    if (includeDescription) {
        descriptionCell = `<td><span class="text-secondary">${t.description || '-'}</span></td>`;
    }
    
    tr.innerHTML = `
        <td>${formatDate(t.date)}</td>
        <td style="font-weight: 500;">${t.title}</td>
        <td>${typeBadge}</td>
        <td>${categoryTag}</td>
        ${descriptionCell}
        <td class="${amtClass}">${formattedAmt}</td>
        <td class="text-right">
            <button class="action-btn btn-edit" onclick="editTransaction(${t.id})" title="Edit"><i class="fa-solid fa-pen-to-square"></i></button>
            <button class="action-btn btn-delete" onclick="deleteTransaction(${t.id})" title="Delete"><i class="fa-solid fa-trash-can"></i></button>
        </td>
    `;
    return tr;
}

// --- Chart Renderings ---
function renderDashboardCharts() {
    const trendCanvas = document.getElementById("monthlyTrendChart");
    const expenseCanvas = document.getElementById("expenseCategoryChart");
    
    const trendData = state.stats.monthly_trend || {};
    const months = Object.keys(trendData);
    
    const incomeTrend = months.map(m => trendData[m].income || 0);
    const expenseTrend = months.map(m => trendData[m].expense || 0);
    const savingsTrend = months.map(m => trendData[m].savings || 0);
    
    if (monthlyTrendChartInstance) monthlyTrendChartInstance.destroy();
    
    monthlyTrendChartInstance = new Chart(trendCanvas, {
        type: 'bar',
        data: {
            labels: months.map(m => {
                const [year, month] = m.split('-');
                const date = new Date(year, month - 1);
                return date.toLocaleString('default', { month: 'short', year: '2-digit' });
            }),
            datasets: [
                {
                    label: 'Income',
                    data: incomeTrend,
                    backgroundColor: 'hsl(142, 72%, 45%)',
                    borderRadius: 4
                },
                {
                    label: 'Expenses',
                    data: expenseTrend,
                    backgroundColor: 'hsl(350, 80%, 60%)',
                    borderRadius: 4
                },
                {
                    label: 'Savings',
                    data: savingsTrend,
                    backgroundColor: 'hsl(190, 85%, 45%)',
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    labels: { color: 'hsl(215, 20%, 65%)', font: { family: 'Outfit' } }
                }
            },
            scales: {
                x: {
                    grid: { color: 'rgba(255,255,255,0.05)' },
                    ticks: { color: 'hsl(215, 15%, 55%)' }
                },
                y: {
                    grid: { color: 'rgba(255,255,255,0.05)' },
                    ticks: { color: 'hsl(215, 15%, 55%)' }
                }
            }
        }
    });

    const expenseCats = state.stats.expense_by_category || [];
    if (expenseChartInstance) expenseChartInstance.destroy();
    
    if (expenseCats.length === 0) {
        expenseCanvas.style.display = 'none';
        const parent = expenseCanvas.parentElement;
        let placeholder = parent.querySelector(".no-chart-data");
        if (!placeholder) {
            placeholder = document.createElement("div");
            placeholder.className = "no-chart-data";
            placeholder.style.color = "var(--text-muted)";
            placeholder.style.textAlign = "center";
            placeholder.style.paddingTop = "100px";
            placeholder.innerText = "No expense data logged.";
            parent.appendChild(placeholder);
        }
    } else {
        expenseCanvas.style.display = 'block';
        const p = expenseCanvas.parentElement.querySelector(".no-chart-data");
        if (p) p.remove();
        
        expenseChartInstance = new Chart(expenseCanvas, {
            type: 'doughnut',
            data: {
                labels: expenseCats.map(c => c.category),
                datasets: [{
                    data: expenseCats.map(c => c.amount),
                    backgroundColor: [
                        '#ef4444', '#f97316', '#f59e0b', '#eab308',
                        '#84cc16', '#10b981', '#06b6d4', '#3b82f6',
                        '#6366f1', '#8b5cf6', '#d946ef', '#ec4899'
                    ],
                    borderWidth: 1,
                    borderColor: 'hsl(222, 47%, 7%)'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'right',
                        labels: { color: 'hsl(215, 20%, 65%)', font: { family: 'Outfit', size: 10 } }
                    }
                }
            }
        });
    }
}

function renderAnalyticsCharts() {
    const incomeCanvas = document.getElementById("incomeCategoryChart");
    const incomeCats = state.stats.income_by_category || [];
    
    if (incomeChartInstance) incomeChartInstance.destroy();
    
    if (incomeCats.length === 0) {
        incomeCanvas.style.display = 'none';
        const parent = incomeCanvas.parentElement;
        let placeholder = parent.querySelector(".no-chart-data");
        if (!placeholder) {
            placeholder = document.createElement("div");
            placeholder.className = "no-chart-data";
            placeholder.style.color = "var(--text-muted)";
            placeholder.style.textAlign = "center";
            placeholder.style.paddingTop = "100px";
            placeholder.innerText = "No income data logged.";
            parent.appendChild(placeholder);
        }
    } else {
        incomeCanvas.style.display = 'block';
        const p = incomeCanvas.parentElement.querySelector(".no-chart-data");
        if (p) p.remove();
        
        incomeChartInstance = new Chart(incomeCanvas, {
            type: 'doughnut',
            data: {
                labels: incomeCats.map(c => c.category),
                datasets: [{
                    data: incomeCats.map(c => c.amount),
                    backgroundColor: [
                        '#10b981', '#059669', '#34d399', '#6ee7b7',
                        '#a7f3d0', '#d1fae5'
                    ],
                    borderWidth: 1,
                    borderColor: 'hsl(222, 47%, 7%)'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'right',
                        labels: { color: 'hsl(215, 20%, 65%)', font: { family: 'Outfit' } }
                    }
                }
            }
        });
    }
}

function renderDetailedExpenseBreakdown() {
    const container = document.getElementById("expense-category-list");
    container.innerHTML = "";
    
    const expenseCats = state.stats.expense_by_category || [];
    
    if (expenseCats.length === 0) {
        container.innerHTML = '<p style="color: var(--text-muted); text-align: center; padding-top: 50px;">No expense data found.</p>';
        return;
    }
    
    expenseCats.forEach(c => {
        const item = document.createElement("div");
        item.className = "cat-item";
        item.innerHTML = `
            <div class="cat-info">
                <span>${c.category}</span>
                <span class="cat-val">${formatCurrency(c.amount)} <span style="font-weight: normal; font-size: 0.8rem; color: var(--text-muted)">(${c.percentage.toFixed(1)}%)</span></span>
            </div>
            <div class="cat-bar-bg">
                <div class="cat-bar-fill" style="width: ${c.percentage}%"></div>
            </div>
        `;
        container.appendChild(item);
    });
}

// --- Filters Helpers ---
function getFilterParams() {
    const search = document.getElementById("filter-search").value;
    const type = document.getElementById("filter-type").value;
    const category = document.getElementById("filter-category").value;
    const startDate = document.getElementById("filter-start-date").value;
    const endDate = document.getElementById("filter-end-date").value;
    
    const params = new URLSearchParams();
    if (search) params.append("search", search);
    if (type) params.append("type", type);
    if (category) params.append("category", category);
    if (startDate) params.append("start_date", startDate);
    if (endDate) params.append("end_date", endDate);
    
    return params.toString();
}

function applyFilters() {
    if (state.currentSection === "transactions-list") {
        loadTransactionsList();
    }
}

function clearFilters() {
    document.getElementById("filter-search").value = "";
    document.getElementById("filter-type").value = "";
    document.getElementById("filter-category").value = "";
    document.getElementById("filter-start-date").value = "";
    document.getElementById("filter-end-date").value = "";
    applyFilters();
    showToast("Filters cleared");
}

// --- Modal Operations (Add/Edit) ---
function openModal(transaction = null) {
    if (transaction) {
        state.editingTransactionId = transaction.id;
        modalTitle.innerText = "Edit Transaction";
        
        transId.value = transaction.id;
        transTitle.value = transaction.title;
        transAmount.value = transaction.amount;
        transDate.value = transaction.date;
        transType.value = transaction.type;
        
        populateFormCategories(transaction.type, transaction.category);
        
        transDescription.value = transaction.description || "";
    } else {
        state.editingTransactionId = null;
        modalTitle.innerText = "Add Transaction";
        
        transactionForm.reset();
        transId.value = "";
        transDate.value = new Date().toISOString().split('T')[0];
        transCategory.innerHTML = '<option value="" disabled selected>Select type first</option>';
    }
    
    // Update modal balance display
    const modalBalance = document.getElementById('modal-balance');
    if (modalBalance) {
        const currentBalance = document.getElementById('kpi-balance').innerText;
        modalBalance.innerText = `Balance: ${currentBalance}`;
    }
    transactionModal.classList.add("active");
}

function closeModal() {
    transactionModal.classList.remove("active");
    transactionForm.reset();
    state.editingTransactionId = null;
}

// --- Form Submissions (Create & Update) ---
async function handleFormSubmit(e) {
    e.preventDefault();
    
    const data = {
        title: transTitle.value.trim(),
        amount: parseFloat(transAmount.value),
        date: transDate.value,
        type: transType.value,
        category: transCategory.value,
        description: transDescription.value.trim() || null
    };
    
    // --- Balance validation before sending to backend ---
    const balanceText = document.getElementById('kpi-balance').innerText.replace(/[^0-9.-]+/g, "");
    const currentBalance = parseFloat(balanceText) || 0;
    if (data.type === "expense" && data.amount > currentBalance) {
        // Insufficient balance: vibrate modal and show error toast
        transactionModal.classList.add('shake');
        setTimeout(() => transactionModal.classList.remove('shake'), 600);
        showToast("Insufficient balance for this expense", "error");
        return; // abort submission
    }
    
    try {
        if (state.editingTransactionId) {
            await apiRequest(`/api/transactions/${state.editingTransactionId}`, "PUT", data);
            showToast("Transaction updated successfully!");
        } else {
            await apiRequest("/api/transactions", "POST", data);
            showToast("Transaction created successfully!");
        }
        
        closeModal();
        
        if (state.currentSection === "dashboard") {
            loadDashboardData();
        } else if (state.currentSection === "transactions-list") {
            loadTransactionsList();
        } else if (state.currentSection === "analytics") {
            loadAnalyticsData();
        }
    } catch (err) {
        console.error("Save failed", err);
    }
}

// --- Global Functions (called from table row buttons) ---
window.editTransaction = async function(id) {
    try {
        const trans = await apiRequest(`/api/transactions/${id}`);
        openModal(trans);
    } catch (e) {
        console.error("Failed to load transaction details", e);
    }
};

window.deleteTransaction = async function(id) {
    if (confirm("Are you sure you want to delete this transaction? This action is permanent.")) {
        try {
            await apiRequest(`/api/transactions/${id}`, "DELETE");
            showToast("Transaction deleted successfully.");
            
            if (state.currentSection === "dashboard") {
                loadDashboardData();
            } else if (state.currentSection === "transactions-list") {
                loadTransactionsList();
            } else if (state.currentSection === "analytics") {
                loadAnalyticsData();
            }
        } catch (e) {
            console.error("Deletion failed", e);
        }
    }
};

// --- Debounce Helper for Search Input ---
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}
