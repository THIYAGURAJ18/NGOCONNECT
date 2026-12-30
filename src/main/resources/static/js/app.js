/**
* NGO Connect - Frontend Single Page Application Logic
* Integrates with Spring Boot REST APIs using session-based auth & fetch()
*/

// ── State ──────────────────────────────────────────────────
const state = {
  user: null,
  currentView: 'home',
  pendingModal: null,
  disasters: [],
  donations: [],
  requirements: [],
  campaigns: [],
  matches: []
};

// ── Toast Utility ──────────────────────────────────────────
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  const icon = type === 'success' ? '&check;' : type === 'error' ? '&times;' : 'i';
  toast.innerHTML = `<span class="toast-icon">${icon}</span><span class="toast-msg">${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// ── Escaping Helpers ───────────────────────────────────────
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJs(str) {
  if (!str) return '';
  return String(str).replace(/'/g, "\\'").replace(/"/g, '\\"');
}

// ── API Helper ─────────────────────────────────────────────
async function api(url, options = {}) {
  options.credentials = 'include';
  if (options.body && !(options.body instanceof FormData)) {
    options.headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
  }
  try {
    const res = await fetch(url, options);
    if (res.status === 401) {
      if (state.user) {
        state.user = null;
        updateNav();
        showToast('Session expired. Please log in again.', 'warning');
      }
      return null;
    }
    const contentType = res.headers.get('content-type');
    const isJson = contentType && contentType.includes('application/json');
    const data = isJson ? await res.json() : await res.text();

    if (!res.ok) {
      const errMsg = (data && data.message) || (data && data.error) || 'An error occurred';
      throw new Error(errMsg);
    }
    return data;
  } catch (err) {
    console.error('API Error:', err);
    throw err;
  }
}

// ── Navigation & View Switching ────────────────────────────
let logoQuoteTimeout = null;
let logoQuoteCloseTimeout = null;

function onLogoClick() {
  navigateTo('home');
  showLogoQuoteSplash();
}

function showLogoQuoteSplash() {
  const overlay = document.getElementById('logo-quote-splash');
  const timerBar = document.getElementById('logo-quote-timer-bar');
  if (!overlay) return;

  clearTimeout(logoQuoteTimeout);
  clearTimeout(logoQuoteCloseTimeout);

  overlay.classList.remove('hidden', 'closing', 'show');
  if (timerBar) {
    timerBar.classList.remove('running');
    void timerBar.offsetWidth; // restart 3s progress animation
    timerBar.classList.add('running');
  }

  requestAnimationFrame(() => {
    overlay.classList.add('show');
  });

  logoQuoteTimeout = setTimeout(() => {
    hideLogoQuoteSplash();
  }, 3000);
}

function hideLogoQuoteSplash() {
  const overlay = document.getElementById('logo-quote-splash');
  if (!overlay || overlay.classList.contains('hidden')) return;

  clearTimeout(logoQuoteTimeout);
  clearTimeout(logoQuoteCloseTimeout);

  overlay.classList.remove('show');
  overlay.classList.add('closing');

  logoQuoteCloseTimeout = setTimeout(() => {
    overlay.classList.add('hidden');
    overlay.classList.remove('closing');
  }, 280);
}

async function clickHome() {
  if (state.user) {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch { }
    state.user = null;
    updateNav();
    showToast('Logged out of profile. Showing Care Center community needs.', 'info');
  }
  navigateTo('home');
}

function navigateTo(viewId) {
  // Browse Donations is exclusively for Care Centers and NGOs
  if (viewId === 'donations') {
    const isNgoOrCareCenter = state.user && (state.user.role === 'NGO' || state.user.role === 'CONSUMER');
    if (!isNgoOrCareCenter) {
      showToast('Browse Donations is accessible exclusively to registered Care Centers and NGOs.', 'info');
      navigateTo('home');
      return;
    }
  }

  state.currentView = viewId;

  const updateViewDOM = () => {
    document.querySelectorAll('.view-section').forEach(sec => sec.classList.add('hidden'));
    const target = document.getElementById(`view-${viewId}`);
    if (target) {
      target.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    // Update active nav links
    document.querySelectorAll('.navbar-nav a, .mobile-menu a').forEach(a => {
      if (a.getAttribute('data-view') === viewId) {
        a.classList.add('active');
      } else {
        a.classList.remove('active');
      }
    });

    // Close mobile menu if open
    closeMobileMenu();
  };

  const focusViewHeading = () => {
    const target = document.getElementById(`view-${viewId}`);
    const heading = target?.querySelector('h1, h2');
    if (heading) {
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  };

  if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const transition = document.startViewTransition(() => updateViewDOM());
    transition.finished.finally(focusViewHeading);
  } else {
    updateViewDOM();
    focusViewHeading();
  }

  // Load view-specific data
  if (viewId === 'home') loadHome();
  else if (viewId === 'donations') loadDonations();
  else if (viewId === 'requirements') loadRequirements();
  else if (viewId === 'carecenters') loadPublicCareCenters();
  else if (viewId === 'urgent') loadRecommendations();
  else if (viewId === 'campaigns') loadCampaigns();
  else if (viewId === 'disaster') loadDisasterRelief();
  else if (viewId === 'dashboard') loadDashboard();
  else if (viewId === 'profile') loadProfileView();
}

function handleNavSearch(query) {
  const q = (query || '').trim();
  const reqSearch = document.getElementById('filter-req-item');
  if (reqSearch) reqSearch.value = q;
  navigateTo('requirements');
}

function closeMobileMenu() {
  const menu = document.getElementById('mobile-menu');
  if (menu) menu.classList.remove('open');
}

// ── Auth Handling ──────────────────────────────────────────
async function checkAuth() {
  try {
    const user = await api('/api/auth/me');
    state.user = user;
  } catch {
    state.user = null;
  }
  updateNav();
}

function updateNav() {
  const user = state.user;
  const guestNav = document.getElementById('nav-guest-actions');
  const userNav = document.getElementById('nav-user-actions');
  const userChip = document.getElementById('nav-user-chip');
  const dashboardNav = document.getElementById('nav-dashboard-link');
  const profileNav = document.getElementById('nav-profile-link');
  const mobileProfileNav = document.getElementById('mobile-nav-profile');
  const publicLinks = document.querySelectorAll('.nav-public-link');

  if (user) {
    if (guestNav) guestNav.classList.add('hidden');
    if (userNav) userNav.classList.remove('hidden');
    publicLinks.forEach(el => el.classList.add('hidden'));
    if (userChip) {
      const initial = user.name ? user.name.charAt(0).toUpperCase() : 'U';
      userChip.innerHTML = `
        <span class="avatar">${initial}</span>
        <span>${user.name}</span>
        <span class="badge badge-primary text-xs">${user.role}</span>
        ${user.aadhaarVerified ? `<span class="badge badge-success text-xs" style="background:#059669; color:#fff; padding: 2px 6px;" title="Aadhaar Verified Contributor">✓</span>` : ''}
      `;
    }
    if (dashboardNav) dashboardNav.classList.remove('hidden');
    if (profileNav) profileNav.classList.remove('hidden');
    if (mobileProfileNav) mobileProfileNav.classList.remove('hidden');
  } else {
    if (guestNav) guestNav.classList.remove('hidden');
    if (userNav) userNav.classList.add('hidden');
    if (dashboardNav) dashboardNav.classList.add('hidden');
    if (profileNav) profileNav.classList.add('hidden');
    if (mobileProfileNav) mobileProfileNav.classList.add('hidden');
    publicLinks.forEach(el => el.classList.remove('hidden'));
  }

  // Browse Donations: Exclusively visible to NGOs and Care Centers (Consumer)
  const isNgoOrCareCenter = user && (user.role === 'NGO' || user.role === 'CONSUMER');
  const donationsNav = document.getElementById('nav-donations-link');
  const mobileDonationsNav = document.getElementById('mobile-nav-donations');
  if (donationsNav) {
    if (isNgoOrCareCenter) donationsNav.classList.remove('hidden');
    else donationsNav.classList.add('hidden');
  }
  if (mobileDonationsNav) {
    if (isNgoOrCareCenter) mobileDonationsNav.classList.remove('hidden');
    else mobileDonationsNav.classList.add('hidden');
  }

  // Update NGO Emergency Relief Launch Button
  const isNgo = user && user.role === 'NGO';
  const disasterBtn = document.getElementById('btn-launch-disaster');
  const disasterNotice = document.getElementById('ngo-only-disaster-notice');
  if (disasterBtn) {
    if (isNgo) {
      disasterBtn.classList.remove('hidden');
      if (disasterNotice) disasterNotice.classList.add('hidden');
    } else {
      disasterBtn.classList.add('hidden');
      if (disasterNotice) disasterNotice.classList.remove('hidden');
    }
  }
}

async function loginUser(email, password) {
  try {
    const user = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    const pending = state.pendingModal;
    state.pendingModal = null;
    state.user = user;
    updateNav();
    closeModal('modal-login');
    showToast(`Welcome back, ${user.name}!`, 'success');
    navigateTo('dashboard');
    if (pending) {
      openModal(pending);
    }
  } catch (err) {
    showToast(err.message || 'Login failed', 'error');
  }
}

async function quickLogin(email, password) {
  const emailInput = document.getElementById('login-email');
  const passInput = document.getElementById('login-password');
  if (emailInput && passInput) {
    emailInput.value = email;
    passInput.value = password;
  }
  await loginUser(email, password);
}

async function signupUser(formData) {
  try {
    const user = await api('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(formData)
    });
    showToast('Account created successfully! Logging you in...', 'success');
    await loginUser(formData.email, formData.password);
    closeModal('modal-signup');
  } catch (err) {
    showToast(err.message || 'Signup failed', 'error');
  }
}

// ── Aadhaar Card Verification for Contributor ────────────────
let currentAadhaarTxnId = null;

function formatAadhaarInput(input) {
  let val = input.value.replace(/\D/g, '').substring(0, 12);
  let parts = [];
  for (let i = 0; i < val.length; i += 4) {
    parts.push(val.substring(i, i + 4));
  }
  input.value = parts.join(' ');

  const icon = document.getElementById('aadhaar-verify-icon');
  if (icon) {
    if (val.length === 12) {
      if (val.startsWith('0') || val.startsWith('1')) {
        icon.innerHTML = '&times;'; icon.style.color = '#ef4444';
        icon.title = 'Aadhaar cannot start with 0 or 1';
      } else {
        icon.innerHTML = '&check;'; icon.style.color = '#10b981';
        icon.title = '12 Digits Ready';
      }
    } else {
      icon.textContent = '';
      icon.title = 'Enter 12 digits';
    }
  }
}

async function requestAadhaarOtp() {
  const name = document.getElementById('signup-name')?.value.trim();
  const email = document.getElementById('signup-email')?.value.trim();
  const password = document.getElementById('signup-password')?.value;
  const city = document.getElementById('signup-city')?.value.trim();
  const rawAadhaar = document.getElementById('signup-aadhaar')?.value.replace(/\s+/g, '');

  if (!name) {
    showToast('Please enter your full name as in Aadhaar card', 'error');
    document.getElementById('signup-name')?.focus();
    return;
  }
  if (!email || !email.includes('@')) {
    showToast('Please enter a valid email address', 'error');
    document.getElementById('signup-email')?.focus();
    return;
  }
  if (!password || password.length < 6) {
    showToast('Password must be at least 6 characters', 'error');
    document.getElementById('signup-password')?.focus();
    return;
  }
  if (!city) {
    showToast('Please enter your city', 'error');
    document.getElementById('signup-city')?.focus();
    return;
  }
  if (!rawAadhaar || rawAadhaar.length !== 12) {
    showToast('Please enter a valid 12-digit Aadhaar number', 'error');
    document.getElementById('signup-aadhaar')?.focus();
    return;
  }
  if (rawAadhaar.startsWith('0') || rawAadhaar.startsWith('1')) {
    showToast('Invalid Aadhaar: Cannot start with 0 or 1', 'error');
    return;
  }

  const btn = document.getElementById('btn-contributor-send-otp');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" style="width:16px;height:16px;border-width:2px;display:inline-block;vertical-align:middle;margin-right:6px;"></span> Analyzing Aadhaar...`;
  }

  try {
    const res = await api('/api/auth/aadhaar/send-otp', {
      method: 'POST',
      body: JSON.stringify({
        aadhaarNumber: rawAadhaar,
        name: name,
        email: email
      })
    });

    currentAadhaarTxnId = res.txnId;

    // Show OTP Step
    const otpStep = document.getElementById('signup-aadhaar-otp-step');
    const maskedMobileEl = document.getElementById('otp-masked-mobile');
    const demoCodeEl = document.getElementById('otp-demo-code');
    const demoBanner = document.getElementById('otp-demo-banner');

    if (maskedMobileEl) maskedMobileEl.textContent = res.maskedMobile;
    if (demoCodeEl) demoCodeEl.textContent = res.demoOtp;
    if (demoBanner) demoBanner.classList.remove('hidden');

    if (otpStep) {
      otpStep.classList.remove('hidden');
      otpStep.scrollIntoView({ behavior: 'smooth' });
    }

    const otpInput = document.getElementById('signup-otp');
    if (otpInput) {
      otpInput.value = '';
      otpInput.focus();
    }

    if (btn) btn.classList.add('hidden');
    showToast(`Aadhaar Validated! OTP sent to ${res.maskedMobile}`, 'success');
  } catch (err) {
    showToast(err.message || 'Aadhaar analysis failed', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `Analyze Aadhaar & Send OTP`;
    }
  }
}

function cancelAadhaarOtp() {
  const otpStep = document.getElementById('signup-aadhaar-otp-step');
  const btn = document.getElementById('btn-contributor-send-otp');
  if (otpStep) otpStep.classList.add('hidden');
  if (btn) btn.classList.remove('hidden');
  document.getElementById('signup-aadhaar')?.focus();
}

async function verifyAadhaarOtpAndSignup() {
  const otp = document.getElementById('signup-otp')?.value.trim();
  const name = document.getElementById('signup-name')?.value.trim();
  const email = document.getElementById('signup-email')?.value.trim();
  const password = document.getElementById('signup-password')?.value;
  const city = document.getElementById('signup-city')?.value.trim();
  const rawAadhaar = document.getElementById('signup-aadhaar')?.value.replace(/\s+/g, '');

  if (!currentAadhaarTxnId) {
    showToast('Please generate an Aadhaar OTP first', 'error');
    return;
  }
  if (!otp || otp.length !== 6) {
    showToast('Please enter the 6-digit OTP sent to your registered mobile', 'error');
    document.getElementById('signup-otp')?.focus();
    return;
  }

  const btn = document.getElementById('btn-verify-otp-submit');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" style="width:14px;height:14px;border-width:2px;display:inline-block;vertical-align:middle;margin-right:6px;"></span> Validating OTP...`;
  }

  try {
    const user = await api('/api/auth/aadhaar/verify-signup', {
      method: 'POST',
      body: JSON.stringify({
        txnId: currentAadhaarTxnId,
        otp: otp,
        name: name,
        email: email,
        password: password,
        aadhaarNumber: rawAadhaar,
        city: city
      })
    });

    showToast('Aadhaar Verified & Contributor Account Created! Logging you in...', 'success');
    await loginUser(email, password);
    closeModal('modal-signup');
  } catch (err) {
    showToast(err.message || 'OTP validation failed', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `Validate OTP & Sign Up`;
    }
  }
}

function handleSignupSubmit(form) {
  const role = document.getElementById('signup-role')?.value;
  if (role === 'CONTRIBUTOR') {
    requestAadhaarOtp();
  } else {
    signupUser({
      name: document.getElementById('signup-name').value,
      email: document.getElementById('signup-email').value,
      password: document.getElementById('signup-password').value,
      role: role,
      city: document.getElementById('signup-city').value,
      organizationName: document.getElementById('signup-org') ? document.getElementById('signup-org').value : null
    });
  }
}

async function logoutUser() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch { }
  state.user = null;
  updateNav();
  showToast('Logged out successfully', 'info');
  navigateTo('home');
}

// ── Modals Management ──────────────────────────────────────
function openModal(modalId) {
  if (modalId === 'modal-create-donation') {
    if (!state.user) {
      state.pendingModal = 'modal-create-donation';
      showToast('Please log in as a Contributor to post a donation.', 'warning');
      const loginModal = document.getElementById('modal-login');
      if (loginModal) loginModal.classList.add('open');
      return;
    }
    if (state.user.role !== 'CONTRIBUTOR') {
      showToast('Access restricted: Only Contributor accounts can post donations.', 'error');
      return;
    }
  }
  if (modalId === 'modal-create-disaster') {
    if (!state.user) {
      state.pendingModal = 'modal-create-disaster';
      showToast('Please log in as a registered NGO to post emergency disaster relief needs.', 'warning');
      const loginModal = document.getElementById('modal-login');
      if (loginModal) loginModal.classList.add('open');
      return;
    }
    if (state.user.role !== 'NGO') {
      showToast('Access restricted: Only registered NGOs can post emergency disaster relief needs.', 'error');
      return;
    }
  }
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.add('open');
}

function closeModal(modalId) {
  if (modalId === 'modal-login') {
    state.pendingModal = null;
  }
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove('open');
}

// ── Disaster Relief Banner & Hub ───────────────────────────
async function loadDisasterBanner() {
  try {
    const active = await api('/api/disaster/active');
    const banner = document.getElementById('emergency-banner');
    if (!active || active.length === 0) {
      if (banner) banner.classList.add('hidden');
      return;
    }
    state.disasters = active;
    if (banner) {
      banner.classList.remove('hidden');
      const d = active[0];
      const itemsHtml = d.needs ? d.needs.slice(0, 3).map(n =>
        `<span class="disaster-banner-item" onclick="openDisasterDetail(${d.id})">${n.itemName} (${n.quantityPledged}/${n.quantityNeeded})</span>`
      ).join('') : '';

      const timeInfo = d.daysRemaining !== undefined && d.daysRemaining !== null
        ? (d.daysRemaining > 0 ? `${d.daysRemaining}d remaining` : `${d.hoursRemaining || 1}h remaining`)
        : '7-day window';

      banner.innerHTML = `
        <div class="disaster-banner-inner">
          <div class="disaster-banner-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg></div>
          <div class="disaster-banner-content">
            <div class="disaster-banner-title">EMERGENCY RELIEF ACTIVE (Active for 7 Days • ${timeInfo}): ${d.title} (${d.city})</div>
            <div class="disaster-banner-items">
              ${itemsHtml}
              <span class="disaster-banner-item" onclick="navigateTo('disaster')">View All Needs →</span>
            </div>
          </div>
          <div class="disaster-banner-actions flex items-center gap-2">
            <button class="btn btn-sm" style="background: #ffffff; color: #b91c1c; font-weight: 700; border: none; box-shadow: 0 2px 6px rgba(0,0,0,0.15); cursor: pointer;" onclick="goToEmergencyDonate(${d.campaignId || d.id}, ${d.id}, '${(d.title || '').replace(/'/g, "\\'")}')">Help Now (Donate Funds)</button>
            <button class="btn btn-sm btn-outline" style="color: white; border-color: rgba(255,255,255,0.7); cursor: pointer;" onclick="openPledgeModal(${d.id})">Pledge Supplies</button>
          </div>
        </div>
      `;
    }
  } catch (err) {
    console.error('Error loading disaster banner:', err);
  }
}

function goToEmergencyDonate(campaignId, disasterId, title) {
  // 1. Direct user to emergency disaster relief page
  navigateTo('disaster');

  // 2. Open the Razorpay donation modal for this emergency fund
  setTimeout(() => {
    openDonateModal(campaignId, title ? `${title} - Emergency Relief Fund` : 'Emergency Relief Fund');
  }, 120);
}

function openDisasterDetail(id) {
  const d = (state.disasters || []).find(x => x.id === id);
  if (d && d.campaignId) {
    goToEmergencyDonate(d.campaignId, d.id, d.title);
  } else {
    navigateTo('disaster');
  }
}

async function loadDisasterRelief() {
  const container = document.getElementById('disaster-cards-container');
  if (!container) return;
  container.innerHTML = `<div class="page-loading"><div class="spinner"></div></div>`;
  try {
    const list = await api('/api/disaster/active');
    state.disasters = list || [];
    if (state.disasters.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></div>
          <h3>No Active Emergencies</h3>
          <p>There are currently no active disaster relief campaigns.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = state.disasters.map(d => {
      const target = d.moneyTarget || d.targetAmount || 0;
      const raised = d.moneyRaised || d.raisedAmount || 0;
      const pct = d.moneyProgress || (target > 0 ? Math.min(100, Math.round((raised / target) * 100)) : 0);
      const needsHtml = d.needs && d.needs.length > 0 ? `
        <div class="mt-2 mb-2">
          <div class="text-xs font-semibold text-muted mb-1 uppercase">Needed Items:</div>
          <div class="flex flex-wrap gap-1">
            ${d.needs.map(n => `
              <span class="chip ${n.quantityPledged >= n.quantityNeeded ? 'badge-success' : 'badge-warning'}">
                ${n.itemName}: ${n.quantityPledged}/${n.quantityNeeded} ${n.unit || ''}
              </span>
            `).join('')}
          </div>
        </div>
      ` : '';

      const timeBadge = d.daysRemaining !== undefined && d.daysRemaining !== null ? `
        <span class="badge" style="background: #fef2f2; color: #dc2626; border: 1px solid #fecaca; font-size: 0.72rem; font-weight: 700;">
          ⏱️ Active for 7 Days (${d.daysRemaining > 0 ? d.daysRemaining + ' days left' : (d.hoursRemaining || 1) + ' hrs left'})
        </span>
      ` : `
        <span class="badge" style="background: #fef2f2; color: #dc2626; border: 1px solid #fecaca; font-size: 0.72rem; font-weight: 700;">
          ⏱️ Active for 7 Days
        </span>
      `;

      return `
        <div class="card" style="border-left: 4px solid var(--danger);">
          <div class="flex justify-between items-start mb-2">
            <div>
              <div class="flex items-center gap-1 mb-1">
                <span class="badge badge-danger">EMERGENCY RELIEF</span>
                ${timeBadge}
              </div>
              <h3 class="card-title mt-1">${d.title}</h3>
              <p class="card-subtitle">${d.city} • Organized by ${d.createdByNgoName || d.organizationName || 'Verified NGO'}</p>
            </div>
          </div>
          <p class="text-sm text-muted mb-3">${d.description}</p>
          
          ${needsHtml}

          <div class="progress-wrap mt-3">
            <div class="progress-info">
              <span class="progress-label">Relief Fund Target</span>
              <span class="progress-pct">${pct}%</span>
            </div>
            <div class="progress-bar">
              <div class="progress-fill" style="width: ${pct}%; background: linear-gradient(90deg, #ef4444, #f97316);"></div>
            </div>
            <div class="progress-amounts">
              <span class="raised">₹${raised.toLocaleString()} raised</span>
              <span>Target: ₹${target.toLocaleString()}</span>
            </div>
          </div>

          <div class="card-footer flex justify-between items-center gap-2">
            <button class="btn btn-sm btn-outline" onclick="openPledgeModal(${d.id})">Pledge Materials</button>
            <button class="btn btn-sm btn-danger" onclick="openDonateModal(${d.campaignId}, '${d.title.replace(/'/g, "\\'")}')">Donate Funds</button>
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">Failed to load disaster relief: ${err.message}</div>`;
  }
}

// ── Browse Donations ───────────────────────────────────────
async function loadDonations() {
  const alertContainer = document.getElementById('donation-visibility-alert');
  const user = state.user;
  if (alertContainer) {
    if (!user) {
      alertContainer.className = 'alert alert-info mb-3';
      alertContainer.innerHTML = `
        <span class="alert-icon">i</span>
        <div><strong>Community Donation Logistics:</strong> Donations posted by contributors are routed directly to registered <strong>NGOs and Orphanages/Care Centers</strong>. <a href="javascript:void(0)" onclick="openModal('modal-login')" class="font-bold underline" style="color:var(--primary-dark);">Sign in as an NGO</a> to accept supplies for distribution, or as a Contributor to post donations.</div>
      `;
    } else if (user.role === 'CONTRIBUTOR') {
      alertContainer.className = 'alert alert-info mb-3';
      alertContainer.innerHTML = `
        <span class="alert-icon">i</span>
        <div><strong>Contributor Direct Routing:</strong> Your donation posts are displayed directly to registered <strong>NGOs</strong> for collection and delivery. Below are community donation posts. You can also view your personal posts in <a href="javascript:void(0)" onclick="navigateTo('dashboard')" class="font-bold underline" style="color:var(--primary-dark);">My Dashboard</a>.</div>
      `;
    } else if (user.role === 'NGO') {
      alertContainer.className = 'alert alert-success mb-3';
      alertContainer.innerHTML = `
        <span class="alert-icon">&check;</span>
        <div><strong>NGO Dispatch Hub:</strong> Showing community donations contributed by donors. Review details, accept items, and coordinate collection. Accepted items appear in your NGO Operations Center.</div>
      `;
    } else if (user.role === 'CONSUMER') {
      alertContainer.className = 'alert alert-success mb-3';
      alertContainer.innerHTML = `
        <span class="alert-icon">&check;</span>
        <div><strong>Orphanage / Care Center View:</strong> Community donations available for distribution by partner NGOs to your center.</div>
      `;
    }
  }

  const container = document.getElementById('donations-grid');
  if (!container) return;

  container.innerHTML = `<div class="page-loading"><div class="spinner"></div></div>`;

  const category = document.getElementById('filter-donation-cat')?.value || '';
  const city = document.getElementById('filter-donation-city')?.value || '';
  const status = document.getElementById('filter-donation-status')?.value || '';

  const params = new URLSearchParams();
  if (category) params.append('category', category);
  if (city) params.append('city', city);
  if (status) params.append('status', status);

  try {
    const list = await api(`/api/donations?${params.toString()}`);
    state.donations = list || [];
    renderDonationsGrid(container, state.donations);
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">Failed to load donations: ${err.message}</div>`;
  }
}

function renderDonationsGrid(container, list) {
  const now = Date.now();
  const twoDaysMs = 2 * 24 * 60 * 60 * 1000;
  // Filter out any distributed post older than 2 days
  const activeList = (list || []).filter(item => {
    if (item.status === 'DISTRIBUTED' && item.distributedAt) {
      return (now - new Date(item.distributedAt).getTime()) < twoDaysMs;
    }
    return true;
  });

  if (!activeList || activeList.length === 0) {
    const isContributor = state.user && state.user.role === 'CONTRIBUTOR';
    container.innerHTML = `
      <div class="empty-state w-full">
        <div class="empty-state-icon"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg></div>
        <h3>No Donations Available</h3>
        <p>${isContributor ? 'You can click "Create Donation Post" to contribute supplies!' : 'No community donation posts available matching these filters.'}</p>
      </div>
    `;
    return;
  }

  container.innerHTML = activeList.map(item => {
    const isNgo = state.user && state.user.role === 'NGO';
    const isConsumer = state.user && state.user.role === 'CONSUMER';
    const canAccept = isNgo && item.status === 'POSTED';
    const photoHtml = item.photoPath
      ? `<img src="${item.photoPath}" alt="${item.category}" class="card-image" onerror="this.outerHTML='<div class=\\\'card-img-placeholder\\\'\>No Photo</div>'"/>`
      : `<div class="card-img-placeholder"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg></div>`;

    let distributedInfoHtml = '';
    if (item.status === 'DISTRIBUTED') {
      const remainingHours = item.distributedAt
        ? Math.max(0, Math.ceil((new Date(item.distributedAt).getTime() + twoDaysMs - now) / (1000 * 60 * 60)))
        : 48;
      distributedInfoHtml = `
        <div class="alert alert-warning p-2 mt-2 text-xs flex items-center justify-between" style="border-radius: var(--radius-sm);">
          <span>Distributed to beneficiaries</span>
          <span class="font-semibold text-danger">Auto-deletes in ${remainingHours}h</span>
        </div>
      `;
    }

    return `
      <div class="card">
        ${photoHtml}
        <div class="flex justify-between items-start mb-1">
          <span class="badge badge-primary">${item.category}</span>
          <span class="badge badge-status-${item.status}">${item.status}</span>
        </div>
        <h3 class="card-title">${item.quantity} ${item.unit || 'units'} (${item.condition || 'GOOD'} condition)</h3>
        <p class="card-subtitle mb-2">${item.city} • by <strong>${item.contributorName}</strong></p>
        <p class="text-sm text-muted mb-2">${item.description || 'No description provided.'}</p>
        ${distributedInfoHtml}
        
        <div class="card-footer flex justify-between items-center mt-2">
          <span class="text-xs text-light">${new Date(item.createdAt).toLocaleDateString()}</span>
          ${canAccept ? `
            <button class="btn btn-sm btn-primary" onclick="acceptDonationPost(${item.id})">Accept for Distribution</button>
          ` : isConsumer ? `
            <span class="text-xs text-primary font-semibold">Available for Care Center</span>
          ` : item.status === 'DISTRIBUTED' ? `
            <span class="badge badge-warning text-xs">Clearing in 2 days</span>
          ` : `
            <span class="text-xs text-muted">Status: <strong>${item.status}</strong></span>
          `}
        </div>
      </div>
    `;
  }).join('');
}

function openPickupMapModal(address, city, contactNumber, contributorName) {
  const fullAddress = [address, city].filter(Boolean).join(', ');
  const encodedQuery = encodeURIComponent(fullAddress || city || 'India');

  const nameEl = document.getElementById('map-contributor-name');
  const addrEl = document.getElementById('map-pickup-address');
  const contactEl = document.getElementById('map-contact-link');
  const iframe = document.getElementById('pickup-map-iframe');
  const openExt = document.getElementById('map-open-external');
  const openDir = document.getElementById('map-open-directions');

  if (nameEl) nameEl.textContent = contributorName || 'Contributor';
  if (addrEl) addrEl.textContent = fullAddress || 'Not provided';
  if (contactEl) {
    if (contactNumber) {
      contactEl.textContent = contactNumber;
      contactEl.href = `tel:${contactNumber.replace(/\s+/g, '')}`;
    } else {
      contactEl.textContent = 'Not provided';
      contactEl.href = 'javascript:void(0)';
    }
  }
  if (iframe) iframe.src = `https://maps.google.com/maps?q=${encodedQuery}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
  if (openExt) openExt.href = `https://www.google.com/maps/search/?api=1&query=${encodedQuery}`;
  if (openDir) openDir.href = `https://www.google.com/maps/dir/?api=1&destination=${encodedQuery}`;

  openModal('modal-pickup-map');
}

async function acceptDonationPost(id) {
  try {
    await api(`/api/donations/${id}/accept`, { method: 'PUT' });
    showToast('Donation accepted successfully! Checked into your NGO Logistics dashboard.', 'success');
    if (state.currentView === 'donations') loadDonations();
    if (state.user && state.user.role === 'NGO') loadNgoDashboard();
  } catch (err) {
    showToast(err.message || 'Failed to accept donation', 'error');
  }
}

// ── Browse Requirements & Smart Need Recommendations ──────
async function loadRecommendations() {
  const panel = document.getElementById('need-recommendations-panel');
  const summaryEl = document.getElementById('rec-summary-strip');
  const gridEl = document.getElementById('rec-cards-grid');
  const topItemsEl = document.getElementById('rec-top-items-bar');
  if (!panel || !gridEl) return;

  const city = document.getElementById('filter-urgent-city')?.value?.trim() || (state.user && state.user.city ? state.user.city : '');
  const params = new URLSearchParams({ limit: '6' });
  if (city) params.append('city', city);

  try {
    const data = await api(`/api/recommendations?${params.toString()}`);
    renderRecommendations(data, summaryEl, gridEl, topItemsEl);
  } catch (err) {
    gridEl.innerHTML = `<div class="alert alert-error" style="grid-column: 1 / -1;">Failed to analyze recommendations: ${escapeHtml(err.message)}</div>`;
  }
}

function renderRecommendations(data, summaryEl, gridEl, topItemsEl) {
  const summary = data?.summary || {};
  const recs = data?.recommendations || [];
  const topItems = data?.topItems || [];

  if (summaryEl) {
    summaryEl.innerHTML = `
      <div style="background: #ffffff; border: 1px solid #d1fae5; border-radius: 10px; padding: 0.7rem 0.9rem;">
        <div class="text-xs text-muted" style="font-weight: 600;">Open Needs Analyzed</div>
        <div style="font-size: 1.35rem; font-weight: 800; color: #154734;">${summary.totalOpenNeeds ?? 0}</div>
      </div>
      <div style="background: #ffffff; border: 1px solid #fecaca; border-radius: 10px; padding: 0.7rem 0.9rem;">
        <div class="text-xs text-muted" style="font-weight: 600;">Immediate Priority</div>
        <div style="font-size: 1.35rem; font-weight: 800; color: #b91c1c;">${summary.immediateCount ?? 0}</div>
      </div>
      <div style="background: #ffffff; border: 1px solid #fde68a; border-radius: 10px; padding: 0.7rem 0.9rem;">
        <div class="text-xs text-muted" style="font-weight: 600;">Items With Shortage</div>
        <div style="font-size: 1.35rem; font-weight: 800; color: #b45309;">${summary.shortageItemsCount ?? 0}</div>
      </div>
      <div style="background: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 0.7rem 0.9rem;">
        <div class="text-xs text-muted" style="font-weight: 600;">Most Demanded Item</div>
        <div style="font-size: 1.05rem; font-weight: 800; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(summary.topCategory || '—')}</div>
      </div>
    `;
  }

  if (recs.length === 0) {
    gridEl.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 1.25rem; background: #ffffff; border-radius: 10px; border: 1px dashed #cbd5e1;">
        <strong style="color: #0f172a;">No urgent unfulfilled care center needs right now.</strong>
        <p class="text-xs text-muted" style="margin: 0.25rem 0 0;">Once care centers post requirements, the recommendation engine automatically ranks the most immediate needs here.</p>
      </div>
    `;
    if (topItemsEl) topItemsEl.classList.add('hidden');
    return;
  }

  gridEl.innerHTML = recs.map((rec, idx) => {
    const req = rec.requirement || {};
    const qtyText = `${req.quantityNeeded ?? ''} ${req.unit || ''}`.trim() || 'Supplies';
    const centerName = req.postedByName || 'Care Center';
    const isImmediate = rec.priorityLevel === 'IMMEDIATE';
    const isHigh = rec.priorityLevel === 'HIGH';
    const accentColor = isImmediate ? '#dc2626' : isHigh ? '#d97706' : '#154734';
    const badgeBg = isImmediate ? '#fee2e2' : isHigh ? '#fef3c7' : '#dcfce7';
    const badgeText = isImmediate ? '#991b1b' : isHigh ? '#92400e' : '#166534';
    const reasonChips = (rec.reasons || []).slice(0, 3).map(r =>
      `<span style="display:inline-block; font-size:0.7rem; background:#f1f5f9; color:#334155; padding:2px 7px; border-radius:9999px; margin:2px 3px 0 0;">${escapeHtml(r)}</span>`
    ).join('');

    return `
      <div style="background: #ffffff; border: 1px solid #e2e8f0; border-left: 4px solid ${accentColor}; border-radius: 10px; padding: 0.9rem; display: flex; flex-direction: column; justify-content: space-between;">
        <div>
          <div class="flex justify-between items-center mb-1">
            <span style="font-size: 0.7rem; font-weight: 800; padding: 2px 8px; border-radius: 9999px; background: ${badgeBg}; color: ${badgeText};">
              #${idx + 1} · ${escapeHtml(rec.priorityLevel)}
            </span>
            <span style="font-size: 0.75rem; font-weight: 800; color: ${accentColor};">Score ${rec.priorityScore}/100</span>
          </div>
          <h4 style="margin: 0.35rem 0 0.2rem; font-size: 1rem; font-weight: 800; color: #0f172a;">${escapeHtml(req.item || 'Supply Need')}</h4>
          <div class="text-xs text-muted mb-1">🏢 ${escapeHtml(centerName)} • 📍 ${escapeHtml(req.city || 'India')}</div>
          <div class="text-xs" style="color: #334155; margin-bottom: 0.4rem;">
            Need: <strong>${escapeHtml(qtyText)}</strong>
            · Available: <strong>${rec.supplyAvailable}</strong>
            ${rec.supplyGap > 0 ? `· <span style="color:#b91c1c; font-weight:700;">Gap: ${rec.supplyGap}</span>` : ''}
          </div>
          <div style="margin-bottom: 0.65rem;">${reasonChips}</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary btn-full"
          onclick="openFulfillModal('${escapeJs(req.item || '')}', '${escapeJs(req.city || '')}')">
          Fulfill Priority Need →
        </button>
      </div>
    `;
  }).join('');

  if (topItemsEl) {
    if (topItems.length > 0) {
      topItemsEl.classList.remove('hidden');
      topItemsEl.innerHTML = `
        <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.75rem 0.9rem;">
          <div class="text-xs font-bold mb-2" style="color: #0f172a; text-transform: uppercase; letter-spacing: 0.04em;">Top Requested Items Across All Care Centers</div>
          <div class="flex flex-wrap gap-2">
            ${topItems.map(it => `
              <span style="font-size: 0.76rem; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 4px 10px; color: #1e293b;">
                <strong>${escapeHtml(it.item)}</strong> — ${it.totalQuantityNeeded} needed (${it.careCenterCount} center${it.careCenterCount === 1 ? '' : 's'}${it.highUrgencyCount > 0 ? `, <span style="color:#b91c1c; font-weight:700;">${it.highUrgencyCount} urgent</span>` : ''}${it.supplyGap > 0 ? `, gap ${it.supplyGap}` : ''})
              </span>
            `).join('')}
          </div>
        </div>
      `;
    } else {
      topItemsEl.classList.add('hidden');
    }
  }
}

async function loadRequirements() {
  const container = document.getElementById('requirements-grid');
  if (!container) return;
  container.innerHTML = `<div class="page-loading"><div class="spinner"></div></div>`;

  const item = document.getElementById('filter-req-item')?.value || '';
  const city = document.getElementById('filter-req-city')?.value || '';
  const urgency = document.getElementById('filter-req-urgency')?.value || '';

  const params = new URLSearchParams();
  if (item) params.append('item', item);
  if (city) params.append('city', city);
  if (urgency) params.append('urgency', urgency);

  try {
    const list = await api(`/api/requirements?${params.toString()}`);
    state.requirements = list || [];
    renderRequirementsGrid(container, state.requirements);
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">Failed to load requirements: ${err.message}</div>`;
  }
}

function renderRequirementsGrid(container, list) {
  if (!list || list.length === 0) {
    container.innerHTML = `
      <div class="empty-state w-full" style="grid-column: 1 / -1; padding: 3rem 1rem; text-align: center; background: #ffffff; border-radius: 12px; border: 1px dashed #d1d5db;">
        <div class="empty-state-icon" style="margin-bottom: 0.75rem;"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#154734" stroke-width="1.5"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/></svg></div>
        <h3 style="color: #111827; margin-bottom: 0.25rem;">No Care Center Requirements Yet</h3>
        <p class="text-muted text-sm mb-3">All default mock posts have been removed. Only real posts published by Care Centers appear here.</p>
        <button class="btn btn-sm btn-outline" onclick="openModal('modal-login')">Sign In as Care Center to Post a Need →</button>
      </div>
    `;
    return;
  }

  container.innerHTML = list.map(req => {
    const qtyText = `${req.quantityNeeded || req.quantity || ''} ${req.unit || ''}`.trim() || 'Supplies Needed';
    const careCenterName = req.postedByName || req.requesterName || 'Care Center';
    const isCareCenter = (req.postedByRole === 'CONSUMER' || !req.postedByRole);
    const roleLabel = isCareCenter ? 'Care Center / Orphanage' : (req.postedByRole || 'Care Center');
    const statusBadge = req.fulfilled
      ? `<span class="badge badge-success">FULFILLED</span>`
      : `<span class="badge badge-warning" style="background: #fef3c7; color: #b45309; border: 1px solid #fde68a;">ACTIVE NEED</span>`;
    const locationText = req.address ? `${req.city} (${req.address})` : req.city;
    const descSnippet = req.description ? `<p class="text-xs text-muted mb-2" style="line-height: 1.4;">${escapeHtml(req.description)}</p>` : '';

    return `
      <div class="card" style="border-top: 4px solid ${req.urgency === 'HIGH' ? 'var(--urgency-high)' : req.urgency === 'MEDIUM' ? 'var(--urgency-medium)' : 'var(--urgency-low)'}">
        <div class="flex justify-between items-start mb-2">
          <span class="badge badge-urgency-${req.urgency || 'MEDIUM'}">${req.urgency || 'MEDIUM'} URGENCY</span>
          ${statusBadge}
        </div>
        
        <div class="flex items-center gap-1 mb-2">
          <span style="font-size: 0.72rem; font-weight: 700; color: #154734; background: #e8f5e9; padding: 2px 8px; border-radius: 9999px;">
            🏢 ${escapeHtml(careCenterName)}
          </span>
          <span class="text-xs text-muted">(${roleLabel})</span>
        </div>

        <h3 class="card-title" style="margin-bottom: 0.25rem;">${escapeHtml(req.item)}</h3>
        <p class="text-sm font-semibold text-primary mb-1">Required: ${qtyText}</p>
        <p class="card-subtitle mb-2">📍 ${escapeHtml(locationText)} • For: <strong>${escapeHtml(req.forWhom || 'Care Home Residents')}</strong></p>
        ${descSnippet}
        
        <div class="card-footer flex justify-between items-center mt-3 pt-2" style="border-top: 1px solid #f3f4f6;">
          <span class="text-xs text-light">${req.createdAt ? new Date(req.createdAt).toLocaleDateString() : 'Recent'}</span>
          <button class="btn btn-sm btn-primary" onclick="openFulfillModal('${escapeJs(req.item)}', '${escapeJs(req.city || '')}')">I Can Provide This</button>
        </div>
      </div>
    `;
  }).join('');
}

function openFulfillModal(item, city) {
  if (!state.user) {
    showToast('Please log in as a Contributor to donate items.', 'warning');
    openModal('modal-login');
    return;
  }
  openModal('modal-create-donation');
  const catInput = document.getElementById('donation-category');
  const cityInput = document.getElementById('donation-city');
  const descInput = document.getElementById('donation-desc');
  if (cityInput) cityInput.value = city;
  if (descInput) descInput.value = `Fulfilling requirement for: ${item}`;
}

// ── Campaigns & Mock Payments ──────────────────────────────
async function loadCampaigns() {
  const container = document.getElementById('campaigns-grid');
  if (!container) return;
  container.innerHTML = `<div class="page-loading"><div class="spinner"></div></div>`;

  try {
    const list = await api('/api/campaigns');
    state.campaigns = list || [];
    renderCampaignsGrid(container, state.campaigns);
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">Failed to load campaigns: ${err.message}</div>`;
  }
}

function renderCampaignsGrid(container, list) {
  if (!list || list.length === 0) {
    container.innerHTML = `
      <div class="empty-state w-full">
        <div class="empty-state-icon"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg></div>
        <h3>No Active Campaigns</h3>
        <p>No fundraising campaigns currently active.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = list.map(c => {
    const pct = c.targetAmount > 0 ? Math.min(100, Math.round((c.raisedAmount / c.targetAmount) * 100)) : 0;
    return `
      <div class="card">
        <div class="flex justify-between items-start mb-2">
          <span class="badge ${c.type === 'DISASTER' ? 'badge-danger' : 'badge-primary'}">${c.type}</span>
          <span class="badge ${c.active ? 'badge-success' : 'badge-neutral'}">${c.active ? 'ACTIVE' : 'COMPLETED'}</span>
        </div>
        <h3 class="card-title">${c.title}</h3>
        <p class="card-subtitle mb-2">Created by ${c.creatorName} • ${c.organizationName || 'NGO Partner'}</p>
        <p class="text-sm text-muted mb-4">${c.description}</p>

        <div class="progress-wrap">
          <div class="progress-info">
            <span class="progress-label">Goal Progress</span>
            <span class="progress-pct">${pct}%</span>
          </div>
          <div class="progress-bar">
            <div class="progress-fill" style="width: ${pct}%"></div>
          </div>
          <div class="progress-amounts">
            <span class="raised">₹${c.raisedAmount.toLocaleString()} raised</span>
            <span>Target: ₹${c.targetAmount.toLocaleString()}</span>
          </div>
        </div>

        <div class="card-footer flex justify-between items-center flex-wrap gap-2">
          <span class="text-xs text-light">${c.donationCount || 0} donors</span>
          ${c.donationsEnabled
            ? `<button class="btn btn-sm btn-accent" onclick="openDonateModal(${c.id}, '${escapeJs(c.title || '')}')">Donate Money</button>`
            : `<button class="btn btn-sm btn-outline" disabled title="${escapeHtml(c.donationsDisabledReason || 'Recipient payout account not activated')}">Donations Disabled</button>`
          }
        </div>
        ${!c.donationsEnabled && c.donationsDisabledReason
          ? `<p class="text-xs mt-2" style="color: #b45309; background: #fef3c7; border: 1px solid #fde68a; border-radius: 6px; padding: 0.45rem 0.65rem;">${escapeHtml(c.donationsDisabledReason)}</p>`
          : ''
        }
      </div>
    `;
  }).join('');
}

// ── Razorpay Payment Gateway Integration ────────────────────
let currentCampaignId = null;

async function openDonateModal(campaignId, campaignTitle) {
  currentCampaignId = campaignId;
  const titleEl = document.getElementById('donate-modal-campaign-title');
  if (titleEl) titleEl.innerText = campaignTitle || 'Emergency Relief Fund';

  const custom = document.getElementById('custom-donation-amount');
  if (custom) custom.value = '';
  selectPresetAmount(1000);

  // Pre-fill user details if logged in
  if (state.user) {
    const nameEl = document.getElementById('donation-donor-name');
    const emailEl = document.getElementById('donation-donor-email');
    if (nameEl && !nameEl.value) nameEl.value = state.user.name || '';
    if (emailEl && !emailEl.value) emailEl.value = state.user.email || '';
  }

  // Check Razorpay configuration status
  try {
    const cfg = await api('/api/payment/config');
    const badge = document.getElementById('razorpay-status-badge');
    if (badge && cfg) {
      if (cfg.isConfigured) {
        badge.style.background = '#f0fdf4';
        badge.style.borderColor = '#bbf7d0';
        badge.style.color = '#166534';
        badge.innerHTML = `
          <div class="flex items-center gap-2">
            <span style="width: 8px; height: 8px; background: #16a34a; border-radius: 50%; box-shadow: 0 0 6px #16a34a;"></span>
            <span><strong>Razorpay Live Gateway Active:</strong> Payments credited directly to your account</span>
          </div>
          <span class="text-xs font-bold" style="color: #0284c7; background: #e0f2fe; padding: 2px 6px; border-radius: 4px;">256-Bit SSL</span>
        </div>
        `;
      } else {
        badge.style.background = '#fffbeb';
        badge.style.borderColor = '#fde68a';
        badge.style.color = '#92400e';
        badge.innerHTML = `
          <div class="flex items-center gap-2">
            <span style="width: 8px; height: 8px; background: #f59e0b; border-radius: 50%; box-shadow: 0 0 6px #f59e0b;"></span>
            <span><strong>Razorpay Ready (Test Mode):</strong> Add API keys in application.properties for live credit</span>
          </div>
          <span class="text-xs font-bold" style="color: #d97706; background: #fef3c7; padding: 2px 6px; border-radius: 4px;">Sandbox Mode</span>
        `;
      }
    }
  } catch (e) {
    console.warn('Could not fetch payment config:', e);
  }

  openModal('modal-donate-money');
}

function selectPresetAmount(amount) {
  document.querySelectorAll('.amount-chip').forEach(btn => {
    if (parseInt(btn.dataset.amount) === amount) btn.classList.add('selected');
    else btn.classList.remove('selected');
  });
  document.getElementById('selected-donation-amount').value = amount;
  const custom = document.getElementById('custom-donation-amount');
  if (custom) custom.value = '';
}

function handleCustomAmountChange(e) {
  const val = parseFloat(e.target.value);
  if (val > 0) {
    document.querySelectorAll('.amount-chip').forEach(btn => btn.classList.remove('selected'));
    document.getElementById('selected-donation-amount').value = val;
  }
}

async function initiateRazorpayPayment() {
  const amount = parseFloat(document.getElementById('selected-donation-amount').value);
  const note = document.getElementById('donation-donor-note')?.value || '';
  const donorName = document.getElementById('donation-donor-name')?.value || (state.user ? state.user.name : 'Kind Contributor');
  const donorEmail = document.getElementById('donation-donor-email')?.value || (state.user ? state.user.email : '');
  const donorPhone = document.getElementById('donation-donor-phone')?.value || '9876543210';

  if (!amount || amount <= 0) {
    showToast('Please enter a valid donation amount (minimum ₹1)', 'error');
    return;
  }

  if (!donorName || donorName.trim() === '') {
    showToast('Please enter your name for the donation receipt', 'warning');
    return;
  }

  const btn = document.getElementById('btn-confirm-payment');
  if (btn) btn.classList.add('btn-loading');

  try {
    // 1. Create order on server / Razorpay
    const order = await api('/api/payment/create-order', {
      method: 'POST',
      body: JSON.stringify({
        campaignId: currentCampaignId,
        amount,
        donorName,
        donorEmail,
        donorPhone,
        note
      })
    });

    // 2. Open Razorpay Checkout (never fall back to mock payment success)
    if (typeof window.Razorpay !== 'function') {
      throw new Error('Razorpay Checkout script failed to load. Please refresh and try again.');
    }
    const options = {
      key: order.keyId,
      amount: order.amountInPaise,
      currency: order.currency || 'INR',
      name: order.companyName || 'Smart Donation & NGO Connect',
      description: `Campaign Donation: ${order.campaignTitle}`,
      order_id: order.orderId,
      handler: async function (response) {
        await verifyRazorpayPayment({
          razorpayOrderId: response.razorpay_order_id || order.orderId,
          razorpayPaymentId: response.razorpay_payment_id,
          razorpaySignature: response.razorpay_signature,
          campaignId: currentCampaignId,
          amount: amount,
          donorName: donorName,
          note: note
        });
      },
      prefill: {
        name: donorName,
        email: donorEmail,
        contact: donorPhone
      },
      theme: {
        color: '#154734'
      },
      modal: {
        ondismiss: function () {
          showToast('Razorpay payment cancelled.', 'info');
          if (btn) btn.classList.remove('btn-loading');
        }
      }
    };
    const rzp = new window.Razorpay(options);
    rzp.on('payment.failed', function (res) {
      showToast('Payment Failed: ' + (res.error?.description || 'Transaction declined'), 'error');
      if (btn) btn.classList.remove('btn-loading');
    });
    rzp.open();
  } catch (err) {
    showToast(err.message || 'Payment initiation failed', 'error');
    if (btn) btn.classList.remove('btn-loading');
  }
}

async function verifyRazorpayPayment(verificationData) {
  const btn = document.getElementById('btn-confirm-payment');
  try {
    const res = await api('/api/payment/verify', {
      method: 'POST',
      body: JSON.stringify(verificationData)
    });

    closeModal('modal-donate-money');

    const pointsNotice = res.pointsAwarded > 0 ? ` (+${res.pointsAwarded} Impact Points earned!)` : '';
    showToast(`Razorpay Payment of ₹${verificationData.amount.toLocaleString()} Successful! ID: ${res.paymentId}${pointsNotice}`, 'success');

    // Refresh campaigns and dashboards
    loadCampaigns();
    if (state.currentView === 'home') loadHome();
    if (state.currentView === 'disaster') loadDisasterRelief();
    if (state.user && state.user.role === 'CONTRIBUTOR') {
      loadContributorProfile();
    }
  } catch (err) {
    showToast(err.message || 'Payment verification failed', 'error');
  } finally {
    if (btn) btn.classList.remove('btn-loading');
  }
}

// ── Pledge Modal for Disaster Relief ───────────────────────
let currentDisasterId = null;
function openPledgeModal(disasterId) {
  if (!state.user) {
    showToast('Please log in to pledge supplies.', 'warning');
    openModal('modal-login');
    return;
  }
  currentDisasterId = disasterId;
  const d = state.disasters.find(x => x.id === disasterId);
  const select = document.getElementById('pledge-item-select');
  if (select && d && d.needs) {
    select.innerHTML = d.needs.map(n => `<option value="${n.itemName}">${n.itemName} (Needed: ${n.quantityNeeded - n.quantityPledged})</option>`).join('');
  }
  openModal('modal-pledge-material');
}

async function submitPledge() {
  const itemName = document.getElementById('pledge-item-select')?.value;
  const quantity = parseInt(document.getElementById('pledge-quantity')?.value);
  const note = document.getElementById('pledge-notes')?.value || '';

  if (!quantity || quantity <= 0) {
    showToast('Please enter a valid pledge quantity', 'error');
    return;
  }

  try {
    await api(`/api/disaster/${currentDisasterId}/pledge`, {
      method: 'POST',
      body: JSON.stringify({ itemName, quantity, note })
    });
    closeModal('modal-pledge-material');
    showToast(`Successfully pledged ${quantity} ${itemName}! Thank you!`, 'success');
    loadDisasterRelief();
    loadDisasterBanner();
  } catch (err) {
    showToast(err.message || 'Failed to submit pledge', 'error');
  }
}

// ── Home View & Interactive Pulse ─────────────────────────
const HERO_STAGES = [
  {
    pct: '0%',
    title: 'Contributor Lists Supplies',
    desc: 'Aadhaar-verified donors post food, clothes, books, or medical kits with pickup city and photo.'
  },
  {
    pct: '33%',
    title: 'Verified NGO Accepts & Matches',
    desc: 'Smart Matching pairs nearby donations with Care Center needs by category, city, and urgency.'
  },
  {
    pct: '66%',
    title: 'Pickup & Transit Confirmed',
    desc: 'Assigned NGO volunteers collect supplies from the contributor and mark items in transit.'
  },
  {
    pct: '100%',
    title: 'Handover & Photo Proof Uploaded',
    desc: 'Final delivery is logged with beneficiary handover photos and notes for 100% transparency.'
  }
];

function selectHeroStage(idx, btn) {
  const stage = HERO_STAGES[idx];
  if (!stage) return;

  const activeIconSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`;

  document.querySelectorAll('.pulse-step-node').forEach((el, i) => {
    const isCompleted = i < idx;
    const isActive = i === idx;
    el.classList.toggle('completed', isCompleted);
    el.classList.toggle('active', isActive);
    el.setAttribute('aria-selected', isActive ? 'true' : 'false');
    const circle = el.querySelector('.pulse-node-circle');
    if (circle) {
      if (isActive) circle.innerHTML = activeIconSvg;
      else if (isCompleted) circle.textContent = '✓';
      else circle.textContent = String(i + 1);
    }
  });

  const bar = document.getElementById('pulse-stage-progress');
  const titleEl = document.getElementById('pulse-stage-title');
  const descEl = document.getElementById('pulse-stage-desc');
  if (bar) bar.style.width = stage.pct;
  if (titleEl) titleEl.textContent = stage.title;
  if (descEl) descEl.textContent = stage.desc;
  if (btn) btn.blur();
}

async function loadPublicCareCenters(city = '') {
  const container = document.getElementById('public-carecenters-grid');
  if (!container) return;
  container.innerHTML = `<div class="page-loading"><div class="spinner"></div></div>`;
  try {
    const url = city ? `/api/carecenters?city=${encodeURIComponent(city)}` : '/api/carecenters';
    const list = await api(url) || [];
    if (list.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <h3>No Care Centers Found</h3>
          <p>Try clearing the city filter to view all verified care centers.</p>
        </div>
      `;
      return;
    }
    container.innerHTML = list.map(c => `
      <div class="card">
        <div class="flex justify-between items-start mb-2">
          <div>
            <h3 class="card-title">${escapeHtml(c.organizationName || c.name)}</h3>
            <p class="card-subtitle">📍 ${escapeHtml(c.city || 'India')} • ${escapeHtml(c.email || '')}</p>
          </div>
          <span class="badge ${c.verified ? 'badge-success' : 'badge-warning'} text-xs">
            ${c.verified ? '✓ Verified' : 'Pending'}
          </span>
        </div>
        <p class="text-sm text-muted mb-3">
          ${c.openRequirementsCount > 0
        ? `<strong>${c.openRequirementsCount} active need(s):</strong> ${escapeHtml((c.neededItems || []).join(', '))}`
        : 'Currently supplied with no urgent open requests.'}
        </p>
        <div class="card-footer flex justify-between items-center flex-wrap gap-2">
          <span class="text-xs text-muted">📞 ${escapeHtml(c.phone || '')}</span>
          <div class="flex gap-1">
            <button type="button" class="btn btn-sm btn-outline"
              onclick="openCareCenterBasicNeedsModal(${c.id}, '${escapeJs(c.organizationName || c.name)}')">
              🛒 Basic Needs${c.basicNeedsCount > 0 ? ` (${c.basicNeedsCount})` : ''}
            </button>
            <button class="btn btn-sm btn-primary" onclick="openFulfillModal('Supplies for ${escapeJs(c.organizationName || c.name)}', '${escapeJs(c.city || '')}')">Donate Items</button>
          </div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">Failed to load care centers: ${escapeHtml(err.message)}</div>`;
  }
}

function animateCounter(el, target) {
  if (!el) return;
  const end = Math.max(0, Number(target) || 0);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || end === 0) {
    el.textContent = String(end);
    return;
  }
  const duration = 450;
  const startTime = performance.now();
  const step = (now) => {
    const progress = Math.min(1, (now - startTime) / duration);
    el.textContent = String(Math.round(end * progress));
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

async function loadHomePulseMetrics() {
  try {
    const [reqs, donations, careCenters] = await Promise.all([
      api('/api/requirements').catch(() => []),
      api('/api/donations').catch(() => []),
      api('/api/carecenters').catch(() => [])
    ]);
    const openNeedsCount = (reqs || []).filter(r => !r.fulfilled).length;
    animateCounter(document.getElementById('pulse-open-needs'), openNeedsCount);
    animateCounter(document.getElementById('pulse-donations-count'), (donations || []).length);
    animateCounter(document.getElementById('pulse-carecenters-count'), (careCenters || []).length);
  } catch (err) {
    console.error('Pulse metrics error:', err);
  }
}

async function loadHome() {
  await loadDisasterBanner();
  await loadHomePulseMetrics();
}

// ── Dashboards ─────────────────────────────────────────────
async function loadDashboard() {
  if (!state.user) {
    navigateTo('home');
    openModal('modal-login');
    return;
  }

  // Hide all role dashboards
  document.querySelectorAll('.role-dashboard').forEach(d => d.classList.add('hidden'));

  const role = state.user.role;
  if (role === 'CONTRIBUTOR') {
    document.getElementById('dash-contributor')?.classList.remove('hidden');
    loadContributorDashboard();
  } else if (role === 'NGO') {
    document.getElementById('dash-ngo')?.classList.remove('hidden');
    loadNgoDashboard();
  } else if (role === 'CONSUMER') {
    document.getElementById('dash-consumer')?.classList.remove('hidden');
    loadConsumerDashboard();
  }
}

// 1. Contributor Dashboard & Profile Workspace
let contributorStatsCache = null;

async function loadContributorDashboard() {
  const container = document.getElementById('contributor-my-donations');
  const headerContainer = document.getElementById('contributor-profile-header');
  if (container) container.innerHTML = `<div class="page-loading"><div class="spinner"></div></div>`;
  if (headerContainer) headerContainer.innerHTML = `<div class="page-loading"><div class="spinner"></div></div>`;

  try {
    const list = await api('/api/donations/my') || [];
    state.contributorDonations = list;

    // Calculate stats & impact points
    const stats = calculateContributorStats(list);
    contributorStatsCache = stats;

    // 1. Render Profile Header & Stat Pills (Matches Screenshot Layout)
    if (headerContainer && state.user) {
      const u = state.user;
      const firstName = (u.name || 'Friend').split(' ')[0];
      const now = new Date();
      const monthYear = now.toLocaleString('en-US', { month: 'long', year: 'numeric' }).toUpperCase();

      headerContainer.innerHTML = `
        <div class="mb-4">
          <!-- Kicker & Badges -->
          <div class="flex justify-between items-center flex-wrap gap-2 mb-2">
            <div class="text-xs uppercase font-bold" style="letter-spacing: 1.2px; color: #154734;">
              YOUR IMPACT SPACE · ${monthYear}
            </div>
            <div class="flex items-center gap-1">
              <span class="badge badge-success text-xs">✓ Verified Contributor</span>
              ${u.aadhaarVerified ? `<span class="badge text-xs" style="background: #e8f5ee; color: #154734; border: 1px solid #c2e2cf;">✓ Aadhaar Verified</span>` : ''}
              <span class="points-tier-badge text-xs" style="margin: 0;">${stats.tierIcon} Level ${stats.level}: ${stats.tierName}</span>
            </div>
          </div>

          <!-- Greeting Header -->
          <h1 style="color: #0f172a; font-size: clamp(1.8rem, 4vw, 2.35rem); font-weight: 800; margin-bottom: 0.35rem; letter-spacing: -0.025em;">
            Good morning, ${firstName} ✦
          </h1>
          <p style="color: #64748b; font-size: 0.98rem; margin-bottom: 1.75rem;">
            A little kindness goes a long way. Here's where your generosity can make a difference.
          </p>

          <!-- 3 Crisp White Metric Cards Row (Matches Screenshot Design) -->
          <div class="grid-3 gap-3 mb-4">
            <!-- Card 1: Total donations made -->
            <div class="card p-3" style="position: relative; border-radius: 18px; border: 1px solid #e5ebe6; box-shadow: 0 2px 8px rgba(0,0,0,0.03);">
              <div class="flex justify-between items-start mb-2">
                <span style="font-size: 0.85rem; font-weight: 600; color: #64748b;">Total donations made</span>
                <div style="width: 38px; height: 38px; border-radius: 10px; background: #eaf5ef; color: #154734; display: flex; align-items: center; justify-content: center; font-size: 1.15rem;">
                  ♥
                </div>
              </div>
              <div style="font-size: 2.25rem; font-weight: 800; color: #0f172a; line-height: 1.1; margin-bottom: 0.5rem;">
                ${stats.total}
              </div>
              <div class="text-xs" style="color: #10b981; font-weight: 600;">
                ↑ Active contributor · Keep it going
              </div>
            </div>

            <!-- Card 2: Active in pipeline -->
            <div class="card p-3" style="position: relative; border-radius: 18px; border: 1px solid #e5ebe6; box-shadow: 0 2px 8px rgba(0,0,0,0.03);">
              <div class="flex justify-between items-start mb-2">
                <span style="font-size: 0.85rem; font-weight: 600; color: #64748b;">Active in pipeline</span>
                <div style="width: 38px; height: 38px; border-radius: 10px; background: #eaf5ef; color: #154734; display: flex; align-items: center; justify-content: center; font-size: 1.15rem;">
                  🚚
                </div>
              </div>
              <div style="font-size: 2.25rem; font-weight: 800; color: #0f172a; line-height: 1.1; margin-bottom: 0.5rem;">
                ${stats.active}
              </div>
              <div class="text-xs" style="color: #10b981; font-weight: 600;">
                ↑ Community logistics in progress
              </div>
            </div>

            <!-- Card 3: Delivered to care centers -->
            <div class="card p-3" style="position: relative; border-radius: 18px; border: 1px solid #e5ebe6; box-shadow: 0 2px 8px rgba(0,0,0,0.03);">
              <div class="flex justify-between items-start mb-2">
                <span style="font-size: 0.85rem; font-weight: 600; color: #64748b;">Delivered to care centers</span>
                <div style="width: 38px; height: 38px; border-radius: 10px; background: #eaf5ef; color: #154734; display: flex; align-items: center; justify-content: center; font-size: 1.15rem;">
                  🏥
                </div>
              </div>
              <div style="font-size: 2.25rem; font-weight: 800; color: #0f172a; line-height: 1.1; margin-bottom: 0.5rem;">
                ${stats.distributed}
              </div>
              <div class="text-xs" style="color: #64748b; font-weight: 500;">
                Across your local community
              </div>
            </div>
          </div>

          <!-- Hand2Heart Signature Kindness Spotlight Card (Matches Screenshot Hero) -->
          <div class="mb-4" style="background: linear-gradient(135deg, #154734 0%, #0f3a2a 100%); border-radius: 20px; padding: 2.25rem 2.5rem; color: #ffffff; position: relative; overflow: hidden; box-shadow: 0 8px 24px -4px rgba(21, 71, 52, 0.35);">
            <div style="position: absolute; right: -30px; bottom: -30px; width: 220px; height: 220px; background: radial-gradient(circle, rgba(16, 185, 129, 0.3) 0%, transparent 70%); border-radius: 50%; pointer-events: none;"></div>
            <div style="position: relative; z-index: 2; max-width: 700px;">
              <div class="text-xs uppercase font-bold mb-2" style="letter-spacing: 1.5px; color: #86efac;">
                YOUR KINDNESS, IN ACTION
              </div>
              <h2 style="color: #ffffff; font-size: clamp(1.4rem, 3.2vw, 1.75rem); font-weight: 800; line-height: 1.25; margin-bottom: 0.65rem;">
                There's someone who needs exactly what you have.
              </h2>
              <p style="color: #d1fae5; font-size: 0.95rem; line-height: 1.6; margin-bottom: 1.25rem;">
                Our smart matching engine connects donations with verified care centers and orphanages based on real needs, urgency, and distance.
              </p>
              <div class="flex items-center gap-2 flex-wrap">
                <button class="btn btn-sm" style="background: #ffffff; color: #154734; font-weight: 700; border-radius: var(--radius-full); padding: 0.6rem 1.4rem; box-shadow: 0 4px 12px rgba(0,0,0,0.15);" onclick="openModal('modal-create-donation')">
                  + Make a Donation
                </button>
                <button class="btn btn-sm" style="background: transparent; color: #ffffff; border: 1.5px solid rgba(255,255,255,0.4); border-radius: var(--radius-full); padding: 0.6rem 1.4rem;" onclick="switchContributorTab('matches')">
                  Explore Need Matches →
                </button>
              </div>
            </div>
          </div>

        </div>
      `;
    }

    // 2. Reflect Live Emergency Relief Broadcast
    await loadContributorEmergencyAlert();

    // 3. Render Tracking List
    const badge = document.getElementById('contrib-tracking-badge');
    if (badge) badge.textContent = list.length;
    renderContributorTracking(list);

    // 4. Load Smart Care Center Need Matches
    loadContributorNeedMatches();

    // 5. Load Nearby Care Centers
    loadNearbyCareCenters();

    // 6. Render Points View
    renderContributorPointsView(stats);

  } catch (err) {
    if (container) container.innerHTML = `<div class="alert alert-error">Failed to load contributor profile: ${err.message}</div>`;
  }
}

function calculateContributorStats(donations) {
  const total = (donations || []).length;
  let active = 0;
  let distributed = 0;
  let points = 0;

  (donations || []).forEach(d => {
    if (d.status === 'POSTED') {
      active++;
      points += 50;
    } else if (d.status === 'ACCEPTED') {
      active++;
      points += 150;
    } else if (d.status === 'COLLECTED') {
      active++;
      points += 250;
    } else if (d.status === 'DISTRIBUTED') {
      distributed++;
      points += 550;
    }
  });

  // Calculate Tier
  let level = 1;
  let tierName = 'Community Starter';
  let tierIcon = '🌟';
  let nextLevelPoints = 200;
  let prevLevelPoints = 0;

  if (points >= 3500) {
    level = 6;
    tierName = 'Champion of Hope';
    tierIcon = '👑';
    nextLevelPoints = 5000;
    prevLevelPoints = 3500;
  } else if (points >= 2000) {
    level = 5;
    tierName = 'Gold Philanthropist';
    tierIcon = '🥇';
    nextLevelPoints = 3500;
    prevLevelPoints = 2000;
  } else if (points >= 1000) {
    level = 4;
    tierName = 'Silver Benefactor';
    tierIcon = '🥈';
    nextLevelPoints = 2000;
    prevLevelPoints = 1000;
  } else if (points >= 500) {
    level = 3;
    tierName = 'Bronze Giver';
    tierIcon = '🥉';
    nextLevelPoints = 1000;
    prevLevelPoints = 500;
  } else if (points >= 200) {
    level = 2;
    tierName = 'Kind Neighbor';
    tierIcon = '🌿';
    nextLevelPoints = 500;
    prevLevelPoints = 200;
  }

  const progressPercent = Math.min(100, Math.round(((points - prevLevelPoints) / Math.max(1, (nextLevelPoints - prevLevelPoints))) * 100));

  return { total, active, distributed, points, level, tierName, tierIcon, nextLevelPoints, progressPercent };
}

function switchContributorTab(tabName) {
  const tabs = ['tracking', 'matches', 'carecenters', 'rewards'];
  tabs.forEach(t => {
    const btn = document.getElementById(`tab-btn-contrib-${t}`);
    const pane = document.getElementById(`contrib-tab-${t}`);
    if (btn) btn.classList.toggle('active', t === tabName);
    if (pane) pane.classList.toggle('hidden', t !== tabName);
  });
}

function filterContributorTracking() {
  const keyword = (document.getElementById('contrib-search-tracking')?.value || '').toLowerCase().trim();
  const statusFilter = document.getElementById('contrib-filter-status')?.value || '';
  const all = state.contributorDonations || [];

  const filtered = all.filter(item => {
    const matchStatus = !statusFilter || item.status === statusFilter;
    const matchKeyword = !keyword ||
      (item.category && item.category.toLowerCase().includes(keyword)) ||
      (item.city && item.city.toLowerCase().includes(keyword)) ||
      (item.description && item.description.toLowerCase().includes(keyword)) ||
      (item.acceptedByNgoName && item.acceptedByNgoName.toLowerCase().includes(keyword));
    return matchStatus && matchKeyword;
  });

  renderContributorTracking(filtered);
}

function renderContributorTracking(list) {
  const container = document.getElementById('contributor-my-donations');
  if (!container) return;

  if (!list || list.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M20 12v10H4V12"/><path d="M2 7h20v5H2z"/><path d="M12 22V7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg></div>
        <h3>No Donations in Tracking</h3>
        <p>No donation posts match your search or filter. You can click "+ Make a Donation" to start your donation journey!</p>
        <button class="btn btn-sm btn-primary mt-2" onclick="openModal('modal-create-donation')">+ Make a Donation</button>
      </div>
    `;
    return;
  }

  const catIcons = {
    'Food': '🥫',
    'Clothes': '👕',
    'Medicine': '💊',
    'Books': '📚',
    'Electronics': '💻',
    'Other': '📦'
  };

  const stages = [
    { key: 'POSTED', label: 'Prepared & Posted' },
    { key: 'ACCEPTED', label: 'Accepted by NGO' },
    { key: 'COLLECTED', label: 'In Transit' },
    { key: 'DISTRIBUTED', label: 'Delivered' }
  ];

  container.innerHTML = list.map(item => {
    const icon = catIcons[item.category] || '📦';
    const currentIdx = stages.findIndex(s => s.key === item.status);
    const fillPercent = currentIdx === 0 ? 10 : currentIdx === 1 ? 40 : currentIdx === 2 ? 70 : 100;

    let autoDeleteHtml = '';
    if (item.status === 'DISTRIBUTED') {
      const remainingHours = item.distributedAt
        ? Math.max(0, Math.ceil((new Date(item.distributedAt).getTime() + 2 * 24 * 60 * 60 * 1000 - Date.now()) / (1000 * 60 * 60)))
        : 48;
      autoDeleteHtml = `
        <span class="badge badge-warning text-xs">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline; vertical-align:middle; margin-right:3px;"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          Auto-clears in ${remainingHours}h
        </span>
      `;
    }

    // Add delete button for POSTED status posts
    let deleteButtonHtml = '';
    if (item.status === 'POSTED') {
      deleteButtonHtml = `
        <button class="btn btn-sm btn-danger" onclick="deleteContributorPost(${item.id})" title="Delete this donation post">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display:inline; vertical-align:middle; margin-right:3px;">
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            <line x1="10" y1="11" x2="10" y2="17" />
            <line x1="14" y1="11" x2="14" y2="17" />
          </svg>
          Delete
        </button>
      `;
    }

    return `
      <div class="tracking-card">
        <div class="tracking-card-header">
          <div class="flex items-start gap-2">
            <div class="tracking-item-icon">${icon}</div>
            <div>
              <div class="flex items-center gap-1 flex-wrap mb-1">
                <span class="badge badge-primary text-xs">${item.category}</span>
                <span class="text-xs text-muted font-semibold">#DON-${item.id}</span>
                <span class="text-xs text-light">• ${item.condition || 'GOOD'} Condition</span>
              </div>
              <h3 class="card-title" style="margin: 0; font-size: 1.15rem;">${item.quantity} ${item.unit || 'units'} (${item.category})</h3>
              <p class="text-xs text-muted" style="margin-top: 0.2rem;">
                Posted on ${new Date(item.createdAt).toLocaleDateString()} in ${item.city}
                ${item.acceptedByNgoName ? ` • Handover Partner: <strong>${item.acceptedByNgoName}</strong>` : ' • Awaiting NGO pickup partner'}
              </p>
            </div>
          </div>
          <div class="flex items-center gap-1">
            <span class="badge badge-status-${item.status}">${item.status === 'DISTRIBUTED' ? '✓ Delivered' : item.status === 'COLLECTED' ? '🚚 In Transit' : item.status}</span>
            ${autoDeleteHtml}
            ${deleteButtonHtml}
          </div>
        </div>

        ${item.description ? `<p class="text-sm text-muted mb-2">"${item.description}"</p>` : ''}

        <!-- Horizontal Pipeline Tracker -->
        <div class="tracking-track-line">
          <div class="tracking-track-bar">
            <div class="tracking-track-fill" style="width: ${fillPercent}%;"></div>
          </div>
          ${stages.map((st, i) => {
      const isDone = i < currentIdx;
      const isCurrent = i === currentIdx;
      return `
              <div class="track-node ${isDone ? 'completed' : isCurrent ? 'current' : ''}">
                <div class="track-node-circle">
                  ${isDone ? '✓' : i + 1}
                </div>
                <div class="track-node-title">${st.label}</div>
              </div>
            `;
    }).join('')}
        </div>

        <div class="tracking-card-footer mt-2">
          <span>
            ${item.status === 'POSTED' ? '📍 Waiting for a verified local NGO to accept and assign logistics' :
        item.status === 'ACCEPTED' ? `🤝 Accepted by ${item.acceptedByNgoName || 'NGO Partner'} on ${item.acceptedAt ? new Date(item.acceptedAt).toLocaleDateString() : 'recent'}` :
          item.status === 'COLLECTED' ? `🚚 Picked up from your address • En route to beneficiary care center` :
            `🎉 Handed over to care center beneficiaries on ${item.distributedAt ? new Date(item.distributedAt).toLocaleDateString() : 'recent'}`}
          </span>
          <span class="text-xs font-semibold text-primary">Live Tracking Active</span>
        </div>
      </div>
    `;
  }).join('');
}

async function deleteContributorPost(postId) {
  if (!confirm('Are you sure you want to delete this donation post? This action cannot be undone.')) {
    return;
  }
  try {
    await api(`/api/donations/${postId}`, { method: 'DELETE' });
    showToast('Donation post deleted successfully', 'success');
    // Refresh the contributor tracking view
    await loadContributorTracking();
  } catch (err) {
    showToast(err.message || 'Failed to delete donation post', 'error');
  }
}

async function loadContributorEmergencyAlert() {
  const container = document.getElementById('contributor-emergency-alert');
  if (!container) return;
  try {
    const active = await api('/api/disaster/active');
    if (!active || active.length === 0) {
      container.classList.add('hidden');
      return;
    }
    const d = active[0];
    container.classList.remove('hidden');
    const timeRemainingText = d.daysRemaining !== undefined && d.daysRemaining !== null
      ? `• Active for 7 Days (${d.daysRemaining > 0 ? d.daysRemaining + 'd left' : (d.hoursRemaining || 1) + 'h left'})`
      : '• Active for 7 Days';

    container.innerHTML = `
      <div class="contrib-emergency-banner">
        <div style="flex: 1; min-width: 280px;">
          <div class="flex items-center gap-2 mb-1 flex-wrap">
            <span class="contrib-emergency-tag">
              <span style="width: 7px; height: 7px; background: #ef4444; border-radius: 50%; box-shadow: 0 0 8px #ef4444;"></span>
              Live Emergency Relief Alert
            </span>
            <span class="text-xs font-semibold" style="color: #dc2626; font-weight: 700;">${timeRemainingText}</span>
            <span class="text-xs font-semibold text-muted">• ${d.city}</span>
          </div>
          <h3 style="color: #0f172a; font-size: 1.15rem; font-weight: 700; margin-bottom: 0.35rem;">${d.title}</h3>
          <p style="color: #475569; font-size: 0.88rem; margin-bottom: 0.65rem;">${d.description || 'Humanitarian emergency response in progress. Critical supplies needed.'}</p>
          <div class="flex flex-wrap gap-1">
            ${(d.needs || []).slice(0, 3).map(n => `
              <span class="chip" style="background: #f1f5f9; color: #334155; border: 1px solid #e2e8f0; font-size: 0.75rem; font-weight: 600;">
                ${n.itemName}: ${n.quantityPledged}/${n.quantityNeeded} ${n.unit || ''}
              </span>
            `).join('')}
          </div>
        </div>
        <div class="flex items-center gap-2 flex-wrap">
          <button class="btn btn-sm btn-danger" onclick="goToEmergencyDonate(${d.campaignId || d.id}, ${d.id}, '${(d.title || '').replace(/'/g, "\\'")}')">Donate Funds</button>
          <button class="btn btn-sm btn-outline" onclick="openPledgeModal(${d.id})">Pledge Supplies</button>
          <button class="btn btn-sm btn-ghost" onclick="navigateTo('disaster')">Emergency Hub →</button>
        </div>
      </div>
    `;
  } catch (err) {
    container.classList.add('hidden');
  }
}

async function loadContributorNeedMatches() {
  const container = document.getElementById('contributor-need-matches');
  if (!container) return;
  container.innerHTML = `<div class="page-loading"><div class="spinner"></div></div>`;
  try {
    const reqs = await api('/api/requirements');
    const badge = document.getElementById('contrib-matches-badge');
    const unfulfilled = (reqs || []).filter(r => !r.fulfilled);
    if (badge) badge.textContent = unfulfilled.length;

    if (unfulfilled.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></div>
          <h3>No Open Requirements Found</h3>
          <p>Care centers in your network are currently supplied. You can post a general donation anytime!</p>
        </div>
      `;
      return;
    }

    // Sort by: same city first, then HIGH urgency
    const userCity = (state.user && state.user.city) ? state.user.city.toLowerCase().trim() : '';
    unfulfilled.sort((a, b) => {
      const aCityMatch = a.city && a.city.toLowerCase().trim() === userCity;
      const bCityMatch = b.city && b.city.toLowerCase().trim() === userCity;
      if (aCityMatch && !bCityMatch) return -1;
      if (!aCityMatch && bCityMatch) return 1;
      if (a.urgency === 'HIGH' && b.urgency !== 'HIGH') return -1;
      if (a.urgency !== 'HIGH' && b.urgency === 'HIGH') return 1;
      return 0;
    });

    container.innerHTML = `
      <div class="grid-2">
        ${unfulfilled.map(req => {
      const isSameCity = req.city && req.city.toLowerCase().trim() === userCity;
      const matchScore = isSameCity ? (req.urgency === 'HIGH' ? 98 : 92) : (req.urgency === 'HIGH' ? 88 : 78);
      return `
            <div class="recommend-card">
              <div>
                <div class="flex justify-between items-start mb-2 flex-wrap gap-1">
                  <span class="recommend-badge">
                    <span>✨</span> ${matchScore}% Match ${isSameCity ? '• In Your City' : ''}
                  </span>
                  <span class="badge ${req.urgency === 'HIGH' ? 'badge-danger' : 'badge-warning'} text-xs">${req.urgency || 'NORMAL'} NEED</span>
                </div>
                <h3 class="card-title mt-1" style="font-size: 1.1rem;">${req.item} (${req.quantityNeeded} ${req.unit || 'units'})</h3>
                <p class="text-xs text-muted mb-2">
                  Care Center: <strong>${req.postedByName}</strong> (${req.city || 'Nearby'})
                  ${req.forWhom ? ` • For: ${req.forWhom}` : ''}
                </p>
                <p class="text-sm text-muted mb-3">${req.description || 'Care center requirement awaiting generous community donations.'}</p>
              </div>
              <div class="card-footer flex justify-between items-center mt-2 pt-2 border-top">
                <span class="text-xs text-light">${new Date(req.createdAt).toLocaleDateString()}</span>
                <button class="btn btn-sm btn-success" onclick="openDonateForNeed('${req.item}', '${req.city || ''}', 'Fulfilling need for ${req.postedByName}: ${req.quantityNeeded} ${req.unit || 'units'} of ${req.item}')">+ Fulfill Need</button>
              </div>
            </div>
          `;
    }).join('')}
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">Failed to load care center needs: ${err.message}</div>`;
  }
}

async function loadNearbyCareCenters(searchCity) {
  const container = document.getElementById('contributor-nearby-carecenters');
  if (!container) return;
  const userCity = searchCity !== undefined ? searchCity : (state.user && state.user.city ? state.user.city : '');
  try {
    const list = await api('/api/carecenters' + (userCity ? `?city=${encodeURIComponent(userCity)}` : ''));
    if (!list || list.length === 0) {
      container.innerHTML = `
        <div class="empty-state w-full">
          <h3>No Care Centers Found</h3>
          <p>No registered care centers found matching "${userCity}".</p>
        </div>
      `;
      return;
    }

    container.innerHTML = list.map(c => {
      const isLocal = userCity && c.city && c.city.toLowerCase() === userCity.toLowerCase();
      return `
        <div class="card">
          <div class="flex justify-between items-start mb-2">
            <div>
              <div class="flex items-center gap-1 mb-1">
                <span class="badge badge-primary text-xs">Care Center</span>
                ${isLocal ? `<span class="badge badge-success text-xs">In Your City</span>` : ''}
                ${c.verified ? `<span class="badge badge-neutral text-xs">Verified</span>` : ''}
              </div>
              <h3 class="card-title">${c.organizationName || c.name}</h3>
              <p class="card-subtitle">${c.city} • Contact: ${c.phone || c.email}</p>
            </div>
          </div>
          <p class="text-sm text-muted mb-3">
            ${c.openRequirementsCount > 0
          ? `<strong class="text-primary">${c.openRequirementsCount} active need(s):</strong> ${c.neededItems.join(', ')}`
          : 'Registered verified Care Center & Orphanage accepting direct contributions.'}
          </p>
          <div class="card-footer flex justify-between items-center">
            <span class="text-xs text-muted">${c.openRequirementsCount} open needs</span>
            <button class="btn btn-sm btn-primary" onclick="openDonateForNeed('', '${c.city}', 'Direct donation for ${c.organizationName || c.name}')">+ Direct Donate</button>
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">Failed to load care centers: ${err.message}</div>`;
  }
}

function renderContributorPointsView(stats) {
  const container = document.getElementById('contributor-points-view');
  if (!container) return;
  const s = stats || contributorStatsCache || { points: 0, level: 1, tierName: 'Community Starter', tierIcon: '🌟', nextLevelPoints: 200, progressPercent: 0 };

  container.innerHTML = `
    <div class="points-hero-card">
      <div>
        <span class="points-tier-badge">${s.tierIcon} Level ${s.level}: ${s.tierName}</span>
        <h2 style="color: #0f172a; font-size: 1.85rem; font-weight: 800; margin-bottom: 0.35rem;">${s.points} Impact Karma Points</h2>
        <p style="color: #475569; font-size: 0.92rem; margin-bottom: 1rem;">
          You are a recognized contributor making real impact in your community. 
          ${s.nextLevelPoints - s.points > 0 ? `<strong>${s.nextLevelPoints - s.points} points</strong> needed to reach next tier.` : 'You have achieved the highest contributor status!'}
        </p>
        <div style="background: #e2e8f0; border-radius: var(--radius-full); height: 10px; width: 100%; max-width: 440px; overflow: hidden;">
          <div style="background: linear-gradient(90deg, #10b981, #059669); height: 100%; width: ${s.progressPercent}%; border-radius: var(--radius-full);"></div>
        </div>
      </div>
      <div class="points-circle-counter">
        <span style="font-size: 1.75rem; font-weight: 800; color: #154734;">${s.points}</span>
        <span style="font-size: 0.7rem; font-weight: 700; color: #059669; text-transform: uppercase;">Points</span>
      </div>
    </div>

    <div class="card p-3 mb-3">
      <h3 class="mb-2" style="font-size: 1.1rem;">How You Earn Points for Donations</h3>
      <div class="grid-4 text-center">
        <div class="p-2" style="background: var(--surface-2); border-radius: var(--radius-sm);">
          <div style="font-size: 1.4rem;">📝</div>
          <strong class="text-primary">+50 Pts</strong>
          <div class="text-xs text-muted mt-1">Post a Donation</div>
        </div>
        <div class="p-2" style="background: var(--surface-2); border-radius: var(--radius-sm);">
          <div style="font-size: 1.4rem;">🤝</div>
          <strong class="text-primary">+100 Pts</strong>
          <div class="text-xs text-muted mt-1">NGO Accepts Post</div>
        </div>
        <div class="p-2" style="background: var(--surface-2); border-radius: var(--radius-sm);">
          <div style="font-size: 1.4rem;">🚚</div>
          <strong class="text-primary">+150 Pts</strong>
          <div class="text-xs text-muted mt-1">Picked Up & In Transit</div>
        </div>
        <div class="p-2" style="background: var(--surface-2); border-radius: var(--radius-sm);">
          <div style="font-size: 1.4rem;">🎉</div>
          <strong class="text-primary">+250 Pts</strong>
          <div class="text-xs text-muted mt-1">Delivered to Care Center</div>
        </div>
      </div>
    </div>
  `;
}

function openDonateForNeed(category, city, description) {
  openModal('modal-create-donation');
  if (category) {
    const catSelect = document.getElementById('donation-category');
    if (catSelect) {
      for (let i = 0; i < catSelect.options.length; i++) {
        if (catSelect.options[i].value.toLowerCase() === category.toLowerCase()) {
          catSelect.selectedIndex = i;
          break;
        }
      }
    }
  }
  const form = document.getElementById('form-create-donation');
  if (form) {
    if (city && form.elements['city']) form.elements['city'].value = city;
    if (description && form.elements['description']) form.elements['description'].value = description;
  }
}

// 2. NGO Dashboard
function switchNgoTab(tabName) {
  const tabs = ['available', 'accepted', 'matches'];
  tabs.forEach(t => {
    const btn = document.getElementById(`tab-btn-ngo-${t}`);
    const pane = document.getElementById(`ngo-tab-${t}`);
    if (btn) btn.classList.toggle('active', t === tabName);
    if (pane) pane.classList.toggle('hidden', t !== tabName);
  });
}

async function loadNgoDashboard() {
  await Promise.all([
    loadNgoAvailableDonations(),
    loadNgoAcceptedDonations(),
    loadNgoMatches()
  ]);
}

async function loadNgoAvailableDonations() {
  const container = document.getElementById('ngo-available-donations');
  if (!container) return;
  container.innerHTML = `<div class="page-loading"><div class="spinner"></div></div>`;
  try {
    const all = await api('/api/donations');
    const available = (all || []).filter(d => d.status === 'POSTED');
    const countBadge = document.getElementById('ngo-available-count');
    if (countBadge) countBadge.textContent = available.length;

    if (available.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg></div>
          <h3>No Incoming Contributor Donations Right Now</h3>
          <p>When contributors post supplies (food, clothes, medicine, etc.), they will appear here instantly for you to accept and collect!</p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="grid-2 gap-3">
        ${available.map(item => {
      const photoHtml = item.photoPath
        ? `<img src="${item.photoPath}" alt="${item.category}" class="card-image" onerror="this.outerHTML='<div class=\\\'card-img-placeholder\\\'\>No Photo</div>'"/>`
        : `<div class="card-img-placeholder"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg></div>`;
      return `
            <div class="card mb-3" style="border-top: 4px solid var(--primary);">
              ${photoHtml}
              <div class="flex justify-between items-start mb-2">
                <div>
                  <span class="badge badge-primary">${item.category}</span>
                  <h3 class="card-title mt-1">${item.quantity} ${item.unit || 'units'} (${item.condition || 'GOOD'} Condition)</h3>
                  <p class="card-subtitle"><strong>${item.city}</strong> • ${item.address || 'Address provided upon acceptance'}</p>
                </div>
                <span class="badge badge-status-POSTED">AVAILABLE</span>
              </div>
              <div class="p-2 mb-2" style="background: var(--surface-2); border-radius: var(--radius-sm); font-size: 0.85rem;">
                <div><strong>Contributor:</strong> ${escapeHtml(item.contributorName || '')}</div>
                <div class="mt-1"><strong>Pickup Address:</strong> ${escapeHtml(item.address || 'Not provided')}${item.city ? `, ${escapeHtml(item.city)}` : ''}</div>
                <div class="mt-1"><strong>Contact:</strong> ${item.contactNumber ? `<a href="tel:${escapeHtml(item.contactNumber.replace(/\s+/g, ''))}" style="color: var(--primary); font-weight: 700;">📞 ${escapeHtml(item.contactNumber)}</a>` : '<span class="text-muted">Not provided</span>'}</div>
                ${item.description ? `<div class="text-muted mt-1">"${escapeHtml(item.description)}"</div>` : ''}
                <div class="text-xs text-light mt-1">Posted on: ${new Date(item.createdAt).toLocaleDateString()}</div>
              </div>
              <div class="card-footer flex justify-between items-center flex-wrap gap-2">
                <button type="button" class="btn btn-sm btn-outline"
                  onclick="openPickupMapModal('${escapeJs(item.address || '')}', '${escapeJs(item.city || '')}', '${escapeJs(item.contactNumber || '')}', '${escapeJs(item.contributorName || '')}')">
                  📍 View on Google Map
                </button>
                <button class="btn btn-sm btn-primary" onclick="acceptDonationPost(${item.id})">Accept for Distribution</button>
              </div>
            </div>
          `;
    }).join('')}
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">${err.message}</div>`;
  }
}

async function loadNgoAcceptedDonations() {
  const container = document.getElementById('ngo-accepted-donations');
  if (!container) return;
  container.innerHTML = `<div class="page-loading"><div class="spinner"></div></div>`;
  try {
    const myAccepted = await api('/api/donations/accepted') || [];
    const countBadge = document.getElementById('ngo-accepted-count');
    if (countBadge) countBadge.textContent = myAccepted.length;

    if (myAccepted.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg></div>
          <h3>No Accepted Donations Yet</h3>
          <p>Switch to the "Available Contributor Posts" tab to accept supplies for distribution to beneficiaries!</p>
          <button class="btn btn-sm btn-primary mt-2" onclick="switchNgoTab('available')">View Available Contributor Posts</button>
        </div>
      `;
      return;
    }

    container.innerHTML = myAccepted.map(item => `
      <div class="card mb-3">
        <div class="flex justify-between items-start mb-2">
          <div>
            <span class="badge badge-primary">${item.category}</span>
            <h3 class="card-title mt-1">${item.quantity} ${item.unit || 'units'}</h3>
            <p class="card-subtitle">${item.city} • Contributor: ${item.contributorName} (${item.address || 'Pickup location'})</p>
          </div>
          <span class="badge badge-status-${item.status}">${item.status}</span>
        </div>
        <div class="p-2 mb-2" style="background: var(--surface-2); border-radius: var(--radius-sm); font-size: 0.85rem;">
          <div><strong>Pickup Address:</strong> ${escapeHtml(item.address || 'Not provided')}${item.city ? `, ${escapeHtml(item.city)}` : ''}</div>
          <div class="mt-1"><strong>Contact:</strong> ${item.contactNumber ? `<a href="tel:${escapeHtml(item.contactNumber.replace(/\s+/g, ''))}" style="color: var(--primary); font-weight: 700;">📞 ${escapeHtml(item.contactNumber)}</a>` : '<span class="text-muted">Not provided</span>'}</div>
        </div>
        ${item.description ? `<p class="text-sm text-muted mb-2">"${escapeHtml(item.description)}"</p>` : ''}
        <div class="card-footer flex justify-between items-center flex-wrap gap-2">
          <button type="button" class="btn btn-sm btn-outline"
            onclick="openPickupMapModal('${escapeJs(item.address || '')}', '${escapeJs(item.city || '')}', '${escapeJs(item.contactNumber || '')}', '${escapeJs(item.contributorName || '')}')">
            📍 Google Map &amp; Directions
          </button>
          <div class="flex gap-1">
            ${item.status === 'ACCEPTED' ? `
              <button class="btn btn-sm btn-info" onclick="updateDonationStatus(${item.id}, 'COLLECTED')">Mark Collected</button>
            ` : ''}
            ${item.status === 'COLLECTED' ? `
              <button class="btn btn-sm btn-success" onclick="openProofModal(${item.id})">Mark Distributed & Upload Proof</button>
            ` : ''}
            ${item.status === 'DISTRIBUTED' ? `
              <div class="flex items-center gap-1 flex-wrap">
                <span class="badge badge-status-DISTRIBUTED">Distributed to Beneficiaries</span>
                <span class="badge badge-warning text-xs">Auto-deletes in ${item.distributedAt ? Math.max(0, Math.ceil((new Date(item.distributedAt).getTime() + 2 * 24 * 60 * 60 * 1000 - Date.now()) / (1000 * 60 * 60))) : 48}h</span>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">${err.message}</div>`;
  }
}

async function loadNgoMatches() {
  const container = document.getElementById('ngo-matches-list');
  if (!container) return;
  container.innerHTML = `<div class="page-loading"><div class="spinner"></div></div>`;
  try {
    const matches = await api('/api/matches');
    state.matches = matches || [];
    if (state.matches.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-7 7c0 2.5 1.5 4.5 3 6h8c1.5-1.5 3-3.5 3-6a7 7 0 0 0-7-7z"/></svg></div>
          <h3>No Match Suggestions Yet</h3>
          <p>When available donation posts match community requirements in the same city and category, our algorithm will suggest them here!</p>
        </div>
      `;
      return;
    }

    container.innerHTML = state.matches.map(m => {
      const don = m.donation || m.donationPost || {};
      const req = m.requirement || m.requirementPost || {};
      const city = m.city || don.city || req.city || 'Local';
      return `
      <div class="card mb-3" style="border-left: 4px solid var(--info);">
        <div class="flex justify-between items-center mb-2">
          <span class="badge badge-info">Score: ${m.matchScore}% Match</span>
          <span class="badge badge-neutral">${city}</span>
        </div>
        <div class="grid-2 gap-2 mb-3">
          <div class="p-2" style="background: var(--surface-2); border-radius: var(--radius-sm);">
            <div class="text-xs font-semibold text-primary uppercase">Donation Available</div>
            <div class="font-bold">${don.quantity || ''} ${don.unit || ''} ${don.category || ''}</div>
            <div class="text-xs text-muted">By: ${don.contributorName || 'Donor'} (${don.condition || 'Good'})</div>
          </div>
          <div class="p-2" style="background: var(--surface-2); border-radius: var(--radius-sm);">
            <div class="text-xs font-semibold text-accent uppercase">Requirement Needed</div>
            <div class="font-bold">${req.quantityNeeded || req.quantity || ''} ${req.unit || ''} of ${req.item || ''}</div>
            <div class="text-xs text-muted">For: ${req.forWhom || 'Care center'}</div>
          </div>
        </div>
        <div class="card-footer flex justify-between items-center">
          <span class="text-xs text-muted">${m.matchReason || ''}</span>
          <button class="btn btn-sm btn-primary" onclick="acceptDonationPost(${don.id})">Accept & Connect This Match</button>
        </div>
      </div>
    `;
    }).join('');
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">${err.message}</div>`;
  }
}

async function updateDonationStatus(id, newStatus) {
  try {
    if (newStatus === 'COLLECTED') {
      await api(`/api/donations/${id}/collect`, { method: 'PUT' });
    } else if (newStatus === 'ACCEPTED') {
      await api(`/api/donations/${id}/accept`, { method: 'PUT' });
    } else {
      await api(`/api/donations/${id}/status?status=${newStatus}`, { method: 'PUT' });
    }
    showToast(`Status updated to ${newStatus}`, 'success');
    loadNgoDashboard();
    if (state.currentView === 'donations') loadDonations();
  } catch (err) {
    showToast(err.message || 'Status update failed', 'error');
  }
}

let currentDistributeId = null;
function openProofModal(donationId) {
  currentDistributeId = donationId;
  openModal('modal-proof-distribution');
}

async function submitProofDistribution() {
  const note = document.getElementById('distribute-notes')?.value || '';
  const photoInput = document.getElementById('distribute-photo');
  const formData = new FormData();
  formData.append('note', note);
  if (photoInput && photoInput.files[0]) {
    formData.append('photo', photoInput.files[0]);
    formData.append('proofPhoto', photoInput.files[0]);
  }

  try {
    await api(`/api/donations/${currentDistributeId}/distribute`, {
      method: 'POST',
      body: formData
    });
    closeModal('modal-proof-distribution');
    showToast('Proof uploaded! Donation marked as DISTRIBUTED (Auto-deletes from website in 2 days).', 'success');
    loadNgoDashboard();
    if (state.currentView === 'donations') loadDonations();
  } catch (err) {
    showToast(err.message || 'Failed to submit proof', 'error');
  }
}

// 3. Care Center Dashboard
function openCareCenterRequirementModal() {
  openModal('modal-create-requirement');
  if (state.user) {
    const cityInput = document.getElementById('req-city-input');
    const addressInput = document.getElementById('req-address-input');
    if (cityInput && !cityInput.value) cityInput.value = state.user.city || '';
    if (addressInput && !addressInput.value) addressInput.value = state.user.address || '';
  }
}

async function loadConsumerDashboard() {
  loadConsumerBasicNeeds();
  const container = document.getElementById('consumer-my-requirements');
  const headerContainer = document.getElementById('carecenter-profile-header');
  if (!container) return;
  container.innerHTML = `<div class="page-loading"><div class="spinner"></div></div>`;

  try {
    const list = await api('/api/requirements/my') || [];

    // Render Care Center Profile Header
    if (headerContainer && state.user) {
      const activeNeeds = list.filter(r => !r.fulfilled).length;
      const fulfilledNeeds = list.filter(r => r.fulfilled).length;
      headerContainer.innerHTML = `
        <div class="contrib-profile-banner mb-3">
          <div class="flex items-center gap-3">
            <div class="contrib-avatar" style="background: linear-gradient(135deg, #059669, #10b981);">
              🏥
            </div>
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h2 style="color: #0f172a; margin: 0; font-size: 1.35rem; font-weight: 800;">${escapeHtml(state.user.organizationName || state.user.name)}</h2>
                <span class="badge badge-success text-xs">✓ Verified Care Center</span>
              </div>
              <p style="color: #475569; font-size: 0.85rem; margin: 0.2rem 0 0 0;">
                ${escapeHtml(state.user.city || 'India')} • ${escapeHtml(state.user.email)} • Official Care Center &amp; Orphanage Portal
              </p>
            </div>
          </div>
          <div class="contrib-profile-stats">
            <div class="contrib-stat-pill">
              <span class="stat-num">${list.length}</span>
              <span class="stat-lbl">Total Posts</span>
            </div>
            <div class="contrib-stat-pill">
              <span class="stat-num" style="color: #dc2626;">${activeNeeds}</span>
              <span class="stat-lbl">Open Needs</span>
            </div>
            <div class="contrib-stat-pill">
              <span class="stat-num" style="color: #059669;">${fulfilledNeeds}</span>
              <span class="stat-lbl">Fulfilled</span>
            </div>
          </div>
        </div>
      `;
    }

    if (list.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/></svg></div>
          <h3>No Requirements Posted Yet</h3>
          <p>Your care center has not posted any supply requirements. Click below to publish your first need so community contributors and NGOs can deliver it to you!</p>
          <button class="btn btn-primary mt-2" onclick="openCareCenterRequirementModal()">+ Post Your First Requirement</button>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="grid-2">
        ${list.map(req => {
      const isHigh = req.urgency === 'HIGH';
      return `
            <div class="card" style="border-left: 4px solid ${req.fulfilled ? 'var(--neutral)' : isHigh ? 'var(--danger)' : 'var(--accent)'};">
              <div class="flex justify-between items-start mb-2">
                <div>
                  <div class="flex items-center gap-1 mb-1">
                    <span class="badge ${req.fulfilled ? 'badge-neutral' : isHigh ? 'badge-danger' : 'badge-warning'} text-xs">
                      ${req.fulfilled ? '✓ FULFILLED' : (req.urgency || 'MEDIUM') + ' URGENCY'}
                    </span>
                    <span class="text-xs text-muted font-semibold">#REQ-${req.id}</span>
                  </div>
                  <h3 class="card-title mt-1" style="font-size: 1.15rem;">${req.item} (${req.quantityNeeded} ${req.unit || 'units'})</h3>
                  <p class="card-subtitle text-xs" style="margin-top: 0.2rem;">
                    For: <strong>${req.forWhom || 'Care center residents'}</strong> • ${req.city}
                  </p>
                </div>
              </div>

              ${req.description ? `<p class="text-sm text-muted mb-2">"${req.description}"</p>` : ''}
              ${req.address ? `<p class="text-xs text-muted mb-3">📍 Delivery Location: ${req.address}</p>` : ''}

              <div class="card-footer flex justify-between items-center pt-2 border-top flex-wrap gap-1">
                <span class="text-xs text-light">Posted: ${new Date(req.createdAt).toLocaleDateString()}</span>
                <div class="flex gap-1">
                  <button class="btn btn-sm ${req.fulfilled ? 'btn-outline' : 'btn-success'}" onclick="toggleRequirementFulfilled(${req.id})">
                    ${req.fulfilled ? 'Re-open Need' : '✓ Mark Fulfilled'}
                  </button>
                  <button class="btn btn-sm btn-ghost text-danger" onclick="deleteRequirement(${req.id})" title="Delete post">
                    ✕ Delete
                  </button>
                </div>
              </div>
            </div>
          `;
    }).join('')}
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">${err.message}</div>`;
  }
}

async function toggleRequirementFulfilled(id) {
  try {
    await api(`/api/requirements/${id}/fulfill`, { method: 'PUT' });
    showToast('Requirement status updated!', 'success');
    loadConsumerDashboard();
    loadRequirements();
  } catch (err) {
    showToast(err.message || 'Failed to update requirement', 'error');
  }
}

async function deleteRequirement(id) {
  if (!confirm('Are you sure you want to remove this requirement post?')) return;
  try {
    await api(`/api/requirements/${id}`, { method: 'DELETE' });
    showToast('Requirement removed successfully', 'success');
    loadConsumerDashboard();
    loadRequirements();
  } catch (err) {
    showToast(err.message || 'Failed to delete requirement', 'error');
  }
}

// ── Form Submissions ───────────────────────────────────────
// ── My Profile (Location + Encrypted Bank/KYC & Razorpay Route) ──
async function loadProfileView() {
  if (!state.user) {
    showToast('Please log in to view your profile.', 'warning');
    openModal('modal-login');
    return;
  }
  try {
    const p = await api('/api/profile/me');
    renderProfileForm(p);
  } catch (err) {
    showToast(err.message || 'Failed to load profile', 'error');
  }
}

function renderProfileForm(p) {
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val != null ? val : '';
  };
  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val || '—';
  };

  setVal('prof-address', p.address);
  setVal('prof-city', p.city);
  setVal('prof-state', p.state);
  setVal('prof-pincode', p.pincode);
  setVal('prof-lat', p.latitude);
  setVal('prof-lng', p.longitude);

  const bankSection = document.getElementById('profile-bank-section');
  if (!bankSection) return;
  if (!p.bankDetailsSupported) {
    bankSection.classList.add('hidden');
    return;
  }
  bankSection.classList.remove('hidden');

  const statusBadge = document.getElementById('prof-rzp-status-badge');
  const statusMsg = document.getElementById('prof-rzp-status-msg');
  const refreshBtn = document.getElementById('btn-refresh-rzp');
  const status = (p.razorpayAccountStatus || 'NOT_CONFIGURED').toUpperCase();

  if (statusBadge) {
    statusBadge.textContent = status;
    statusBadge.className = 'badge ' + (status === 'ACTIVATED' ? 'badge-success' : (status === 'FAILED' ? 'badge-danger' : 'badge-warning'));
  }
  if (statusMsg) {
    if (p.razorpayStatusMessage) {
      statusMsg.textContent = p.razorpayStatusMessage;
      statusMsg.classList.remove('hidden');
    } else {
      statusMsg.classList.add('hidden');
    }
  }
  if (refreshBtn) {
    refreshBtn.classList.toggle('hidden', !p.razorpayAccountId);
  }

  const summary = document.getElementById('prof-bank-summary');
  if (summary) {
    if (p.bankDetailsConfigured) {
      summary.classList.remove('hidden');
      setText('sum-acct-holder', p.accountHolderName);
      setText('sum-acct-masked', p.accountNumberMasked);
      setText('sum-ifsc', p.ifscCode);
      setText('sum-pan-masked', p.panMasked);
      setText('sum-gst-masked', p.gstMasked || 'Not provided');
      setText('sum-rzp-id', p.razorpayAccountId || 'Pending setup');
    } else {
      summary.classList.add('hidden');
    }
  }

  setVal('prof-acct-holder', p.accountHolderName);
  setVal('prof-ifsc', p.ifscCode);
  setVal('prof-biz-type', p.businessType || 'ngo');
  setVal('prof-legal-name', p.legalBusinessName || p.organizationName || p.name);
  setVal('prof-stk-name', p.stakeholderName);
  setVal('prof-stk-email', p.stakeholderEmail || p.email);
  // Never prefill raw sensitive numbers
  setVal('prof-acct-num', '');
  setVal('prof-acct-num-confirm', '');
  setVal('prof-pan', '');
  setVal('prof-gst', '');
  setVal('prof-stk-pan', '');
  setVal('prof-current-password', '');
  toggleStakeholderFields();
}

function toggleStakeholderFields() {
  const bizType = document.getElementById('prof-biz-type')?.value || 'ngo';
  const wrap = document.getElementById('prof-stakeholder-fields');
  if (wrap) {
    wrap.classList.toggle('hidden', bizType === 'individual');
  }
}

function useMyLocation() {
  if (!navigator.geolocation) {
    showToast('Geolocation is not supported by your browser.', 'warning');
    return;
  }
  const btn = document.getElementById('btn-use-location');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Locating...';
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const latEl = document.getElementById('prof-lat');
      const lngEl = document.getElementById('prof-lng');
      if (latEl) latEl.value = pos.coords.latitude.toFixed(6);
      if (lngEl) lngEl.value = pos.coords.longitude.toFixed(6);
      showToast('Location coordinates captured!', 'success');
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Use my location';
      }
    },
    (err) => {
      showToast('Unable to get location: ' + (err.message || 'permission denied'), 'error');
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Use my location';
      }
    }
  );
}

async function handleSaveLocation(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-save-location');
  const latRaw = document.getElementById('prof-lat')?.value;
  const lngRaw = document.getElementById('prof-lng')?.value;
  const payload = {
    address: document.getElementById('prof-address')?.value?.trim() || null,
    city: document.getElementById('prof-city')?.value?.trim() || null,
    state: document.getElementById('prof-state')?.value?.trim() || null,
    pincode: document.getElementById('prof-pincode')?.value?.trim() || null,
    latitude: latRaw ? Number(latRaw) : null,
    longitude: lngRaw ? Number(lngRaw) : null
  };
  if (btn) btn.disabled = true;
  try {
    const updated = await api('/api/profile/me/location', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    if (state.user && updated.city) state.user.city = updated.city;
    renderProfileForm(updated);
    showToast('Location details saved!', 'success');
  } catch (err) {
    showToast(err.message || 'Failed to save location', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleSaveBankDetails(e) {
  e.preventDefault();
  const acct = (document.getElementById('prof-acct-num')?.value || '').trim();
  const confirmAcct = (document.getElementById('prof-acct-num-confirm')?.value || '').trim();
  if (acct !== confirmAcct) {
    showToast('Account number and confirm account number must match.', 'error');
    return;
  }

  const btn = document.getElementById('btn-save-bank');
  const payload = {
    currentPassword: document.getElementById('prof-current-password')?.value || '',
    accountHolderName: document.getElementById('prof-acct-holder')?.value?.trim() || '',
    accountNumber: acct,
    confirmAccountNumber: confirmAcct,
    ifscCode: (document.getElementById('prof-ifsc')?.value || '').trim().toUpperCase(),
    businessType: document.getElementById('prof-biz-type')?.value || 'ngo',
    legalBusinessName: document.getElementById('prof-legal-name')?.value?.trim() || '',
    panNumber: (document.getElementById('prof-pan')?.value || '').trim().toUpperCase(),
    gstNumber: (document.getElementById('prof-gst')?.value || '').trim().toUpperCase() || null,
    stakeholderName: document.getElementById('prof-stk-name')?.value?.trim() || null,
    stakeholderEmail: document.getElementById('prof-stk-email')?.value?.trim() || null,
    stakeholderPan: (document.getElementById('prof-stk-pan')?.value || '').trim().toUpperCase() || null
  };

  if (btn) btn.disabled = true;
  try {
    const updated = await api('/api/profile/me/bank', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    renderProfileForm(updated);
    showToast('Bank details encrypted and saved. Route status: ' + (updated.razorpayAccountStatus || 'UPDATED'), 'success');
  } catch (err) {
    showToast(err.message || 'Failed to save bank details', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function refreshRazorpayRouteStatus() {
  const btn = document.getElementById('btn-refresh-rzp');
  if (btn) btn.disabled = true;
  try {
    const updated = await api('/api/profile/me/razorpay/refresh', { method: 'POST' });
    renderProfileForm(updated);
    showToast('Razorpay Route status: ' + (updated.razorpayAccountStatus || 'UNKNOWN'), 'info');
  } catch (err) {
    showToast(err.message || 'Failed to refresh Razorpay status', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ── Care Center Basic Needs Product Catalog (Fixed Products, Price Editable) ──
const basicNeedsState = {
  myItems: [],
  viewerItems: [],
  viewerCart: {},
  viewerTab: 'products',
  viewerMoneyAmount: 1000,
  viewerCareCenterId: null,
  viewerCareCenterName: ''
};

function formatINR(val) {
  const num = Number(val || 0);
  return num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

async function loadConsumerBasicNeeds() {
  const grid = document.getElementById('consumer-basic-needs-grid');
  if (!grid) return;
  grid.innerHTML = `<div class="page-loading" style="grid-column: 1 / -1;"><div class="spinner"></div></div>`;
  try {
    const items = await api('/api/basic-needs/my') || [];
    basicNeedsState.myItems = items;

    grid.innerHTML = items.map(item => {
      const pct = item.quantityNeeded > 0 ? Math.min(100, Math.round(((item.quantityReceived || 0) / item.quantityNeeded) * 100)) : 0;
      const imgHtml = item.imagePath
        ? `<img src="${escapeHtml(item.imagePath)}" alt="${escapeHtml(item.name)}" />`
        : `<span style="font-size: 2rem; color: #94a3b8;">📦</span>`;
      return `
        <div class="basic-need-card">
          ${item.tag ? `<span class="basic-need-tag">${escapeHtml(item.tag)}</span>` : ''}
          <div class="basic-need-img-wrap" style="background: #ffffff;">${imgHtml}</div>
          <div class="basic-need-title" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
          <div class="basic-need-qty-lbl">${item.quantityNeeded} Qty needed</div>
          <div class="basic-need-progress"><div class="basic-need-progress-fill" style="width: ${pct}%;"></div></div>
          <label class="text-xs text-muted" style="font-weight: 600; margin-top: 0.15rem;">Price per ${escapeHtml(item.unit || 'unit')}</label>
          <div class="basic-need-price-edit">
            <div class="basic-need-price-input-wrap">
              <span>₹</span>
              <input type="number" id="bn-price-input-${item.id}" min="1" step="1"
                value="${Number(item.pricePerUnit || 0)}" aria-label="Price per unit for ${escapeHtml(item.name)}" />
            </div>
            <button type="button" class="basic-need-save-btn" id="bn-save-btn-${item.id}"
              onclick="saveBasicNeedPrice(${item.id})">Save</button>
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    grid.innerHTML = `<div class="alert alert-error" style="grid-column: 1 / -1;">${escapeHtml(err.message)}</div>`;
  }
}

async function saveBasicNeedPrice(id) {
  const input = document.getElementById(`bn-price-input-${id}`);
  const btn = document.getElementById(`bn-save-btn-${id}`);
  if (!input) return;

  const price = Number(input.value);
  if (!price || price <= 0) {
    showToast('Please enter a valid price greater than ₹0.', 'warning');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = '...';
  }
  try {
    await api(`/api/basic-needs/${id}/price`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pricePerUnit: price })
    });
    showToast('Price per unit updated! Reflected on Care Centers page.', 'success');
    if (btn) {
      btn.textContent = 'Saved ✓';
      setTimeout(() => {
        btn.textContent = 'Save';
        btn.disabled = false;
      }, 1100);
    }
  } catch (err) {
    showToast(err.message || 'Failed to update price', 'error');
    if (btn) {
      btn.textContent = 'Save';
      btn.disabled = false;
    }
  }
}

function switchBasicNeedsModalTab(tab) {
  basicNeedsState.viewerTab = tab;
  document.getElementById('bn-tab-products')?.classList.toggle('active', tab === 'products');
  document.getElementById('bn-tab-money')?.classList.toggle('active', tab === 'money');
  document.getElementById('bn-pane-products')?.classList.toggle('hidden', tab !== 'products');
  document.getElementById('bn-pane-money')?.classList.toggle('hidden', tab !== 'money');
  updateBasicNeedsCartFooter();
}

function selectBasicNeedsMoney(amount, btn) {
  basicNeedsState.viewerMoneyAmount = Number(amount);
  const input = document.getElementById('bn-custom-money');
  if (input) input.value = String(amount);
  document.querySelectorAll('.bn-money-chip').forEach(el => el.classList.remove('active'));
  if (btn) btn.classList.add('active');
  updateBasicNeedsCartFooter();
}

function onBasicNeedsMoneyInput(val) {
  basicNeedsState.viewerMoneyAmount = Math.max(0, Number(val || 0));
  document.querySelectorAll('.bn-money-chip').forEach(el => el.classList.remove('active'));
  updateBasicNeedsCartFooter();
}

async function openCareCenterBasicNeedsModal(careCenterId, careCenterName) {
  basicNeedsState.viewerCareCenterId = careCenterId;
  basicNeedsState.viewerCareCenterName = careCenterName || 'Care Center';
  basicNeedsState.viewerCart = {};
  basicNeedsState.viewerTab = 'products';
  basicNeedsState.viewerMoneyAmount = 1000;

  const titleEl = document.getElementById('viewer-basic-needs-title');
  const grid = document.getElementById('viewer-basic-needs-grid');
  if (titleEl) titleEl.textContent = `${basicNeedsState.viewerCareCenterName}`;
  if (grid) grid.innerHTML = `<div class="page-loading" style="grid-column: 1 / -1;"><div class="spinner"></div></div>`;
  switchBasicNeedsModalTab('products');
  openModal('modal-carecenter-basic-needs');

  try {
    const items = await api(`/api/basic-needs/carecenter/${careCenterId}`) || [];
    basicNeedsState.viewerItems = items;
    renderBasicNeedsViewer();
  } catch (err) {
    if (grid) grid.innerHTML = `<div class="alert alert-error" style="grid-column: 1 / -1;">${escapeHtml(err.message)}</div>`;
  }
}

function renderBasicNeedsViewer() {
  const grid = document.getElementById('viewer-basic-needs-grid');
  if (!grid) return;
  const items = basicNeedsState.viewerItems;

  grid.innerHTML = items.map(item => {
    const qtyInCart = basicNeedsState.viewerCart[item.id] || 0;
    const pct = item.quantityNeeded > 0 ? Math.min(100, Math.round(((item.quantityReceived || 0) / item.quantityNeeded) * 100)) : 0;
    const imgHtml = item.imagePath
      ? `<img src="${escapeHtml(item.imagePath)}" alt="${escapeHtml(item.name)}" />`
      : `<span style="font-size: 2.2rem; color: #94a3b8;">📦</span>`;
    const actionHtml = qtyInCart > 0
      ? `<div class="basic-need-qty-ctrl">
           <button type="button" onclick="updateBasicNeedCart(${item.id}, -1)">−</button>
           <span>${qtyInCart}</span>
           <button type="button" onclick="updateBasicNeedCart(${item.id}, 1)">+</button>
         </div>`
      : `<button type="button" class="basic-need-add-btn" onclick="updateBasicNeedCart(${item.id}, 1)">Add</button>`;

    return `
      <div class="basic-need-card">
        ${item.tag ? `<span class="basic-need-tag">${escapeHtml(item.tag)}</span>` : ''}
        <div class="basic-need-img-wrap" style="background: #ffffff;">${imgHtml}</div>
        ${actionHtml}
        <div class="basic-need-title" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
        <div class="basic-need-qty-lbl">${item.quantityNeeded} Qty needed</div>
        <div class="basic-need-progress"><div class="basic-need-progress-fill" style="width: ${pct}%;"></div></div>
        <div class="basic-need-price">₹${formatINR(item.pricePerUnit)}<span>/${escapeHtml(item.unit || 'unit')}</span></div>
      </div>
    `;
  }).join('');

  updateBasicNeedsCartFooter();
}

function updateBasicNeedCart(itemId, delta) {
  const next = Math.max(0, (basicNeedsState.viewerCart[itemId] || 0) + delta);
  if (next === 0) delete basicNeedsState.viewerCart[itemId];
  else basicNeedsState.viewerCart[itemId] = next;
  renderBasicNeedsViewer();
}

function updateBasicNeedsCartFooter() {
  const totalEl = document.getElementById('viewer-cart-total');
  const summaryEl = document.getElementById('viewer-cart-summary');
  const btn = document.getElementById('btn-donate-basic-needs');

  if (basicNeedsState.viewerTab === 'money') {
    const amt = Math.max(0, Number(basicNeedsState.viewerMoneyAmount || 0));
    if (totalEl) totalEl.textContent = formatINR(amt);
    if (summaryEl) summaryEl.textContent = `Direct money donation to ${basicNeedsState.viewerCareCenterName}`;
    if (btn) btn.disabled = amt <= 0;
    return;
  }

  let totalQty = 0;
  let totalAmount = 0;
  for (const [idStr, qty] of Object.entries(basicNeedsState.viewerCart)) {
    const item = basicNeedsState.viewerItems.find(x => String(x.id) === idStr);
    if (item && qty > 0) {
      totalQty += qty;
      totalAmount += Number(item.pricePerUnit || 0) * qty;
    }
  }

  if (totalEl) totalEl.textContent = formatINR(totalAmount);
  if (summaryEl) {
    summaryEl.textContent = totalQty > 0
      ? `${totalQty} item${totalQty === 1 ? '' : 's'} selected for ${basicNeedsState.viewerCareCenterName}`
      : 'Select products above to contribute';
  }
  if (btn) btn.disabled = totalAmount <= 0;
}

function donateSelectedBasicNeeds() {
  let totalAmount = 0;
  let noteText = '';

  if (basicNeedsState.viewerTab === 'money') {
    totalAmount = Math.max(0, Number(basicNeedsState.viewerMoneyAmount || 0));
    noteText = `Direct money donation to ${basicNeedsState.viewerCareCenterName}`;
  } else {
    const parts = [];
    for (const [idStr, qty] of Object.entries(basicNeedsState.viewerCart)) {
      const item = basicNeedsState.viewerItems.find(x => String(x.id) === idStr);
      if (item && qty > 0) {
        totalAmount += Number(item.pricePerUnit || 0) * qty;
        parts.push(`${qty}x ${item.name}`);
      }
    }
    noteText = parts.join(', ');
  }

  if (totalAmount <= 0) return;

  closeModal('modal-carecenter-basic-needs');
  const titleEl = document.getElementById('donate-modal-campaign-title');
  const customEl = document.getElementById('custom-donation-amount');
  const selectedEl = document.getElementById('selected-donation-amount');
  const noteEl = document.getElementById('donation-donor-note');
  if (titleEl) titleEl.textContent = `Support ${basicNeedsState.viewerCareCenterName}`;
  if (customEl) customEl.value = String(Math.round(totalAmount));
  if (selectedEl) selectedEl.value = String(Math.round(totalAmount));
  if (noteEl) noteEl.value = noteText;
  document.querySelectorAll('.amount-chip').forEach(ch => ch.classList.remove('selected'));
  openModal('modal-donate-money');
}

async function handleCreateDonation(e) {
  e.preventDefault();
  const form = e.target;
  const formData = new FormData(form);

  try {
    await api('/api/donations', {
      method: 'POST',
      body: formData
    });
    form.reset();
    closeModal('modal-create-donation');
    showToast('Donation post created! It is now visible to partner NGOs and Orphanages.', 'success');
    loadDonations();
    if (state.user && state.user.role === 'CONTRIBUTOR') loadContributorDashboard();
  } catch (err) {
    showToast(err.message || 'Failed to create donation post', 'error');
  }
}

async function handleCreateRequirement(e) {
  e.preventDefault();
  const form = e.target;
  const quantityVal = parseInt(form.quantityNeeded ? form.quantityNeeded.value : form.quantity.value, 10);
  if (isNaN(quantityVal) || quantityVal <= 0) {
    showToast('Please enter a valid numeric quantity', 'error');
    return;
  }

  const data = {
    item: form.item.value.trim(),
    quantityNeeded: quantityVal,
    unit: form.unit ? form.unit.value.trim() : '',
    forWhom: form.forWhom.value.trim(),
    urgency: form.urgency.value,
    city: form.city.value.trim(),
    address: form.address ? form.address.value.trim() : '',
    description: form.description ? form.description.value.trim() : ''
  };

  try {
    await api('/api/requirements', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    form.reset();
    closeModal('modal-create-requirement');
    showToast('Care Center requirement published! It is now live on the Home page.', 'success');
    loadRequirements();
    loadHome();
    if (state.user && state.user.role === 'CONSUMER') loadConsumerDashboard();
  } catch (err) {
    showToast(err.message || 'Failed to create requirement', 'error');
  }
}

async function handleCreateCampaign(e) {
  e.preventDefault();
  const form = e.target;
  const data = {
    title: form.title.value,
    description: form.description.value,
    targetAmount: parseFloat(form.targetAmount.value)
  };

  try {
    await api('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    form.reset();
    closeModal('modal-create-campaign');
    showToast('Fundraising campaign created!', 'success');
    loadCampaigns();
  } catch (err) {
    showToast(err.message || 'Failed to create campaign', 'error');
  }
}

async function handleCreateDisaster(e) {
  e.preventDefault();
  if (!state.user || state.user.role !== 'NGO') {
    showToast('Only registered NGOs are authorized to launch emergency disaster relief.', 'error');
    return;
  }
  const form = e.target;

  // parse needs
  const needs = [];
  const needInputs = form.querySelectorAll('.disaster-need-row');
  needInputs.forEach(row => {
    const item = row.querySelector('.need-item-name')?.value;
    const qty = parseInt(row.querySelector('.need-item-qty')?.value);
    if (item && qty > 0) needs.push({ itemName: item, quantityNeeded: qty, unit: 'units' });
  });

  const moneyTargetVal = parseFloat(form.targetAmount?.value || 10000);
  const data = {
    title: form.title.value,
    description: form.description.value,
    city: form.city.value,
    state: form.city.value,
    moneyTarget: moneyTargetVal,
    targetAmount: moneyTargetVal,
    needs: needs
  };

  try {
    await api('/api/disaster', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    form.reset();
    closeModal('modal-create-disaster');
    showToast('Disaster Relief Campaign Broadcasted!', 'success');
    loadDisasterRelief();
    loadDisasterBanner();
  } catch (err) {
    showToast(err.message || 'Failed to launch relief campaign', 'error');
  }
}

function addDisasterNeedRow() {
  const container = document.getElementById('disaster-needs-container');
  if (!container) return;
  const div = document.createElement('div');
  div.className = 'disaster-need-row form-row mb-1';
  div.innerHTML = `
    <input type="text" class="form-control need-item-name" placeholder="Item name (e.g. Blankets)" required />
    <div class="flex gap-1">
      <input type="number" class="form-control need-item-qty" placeholder="Quantity" min="1" required />
      <button type="button" class="btn btn-sm btn-ghost" onclick="this.closest('.disaster-need-row').remove()">&times;</button>
    </div>
  `;
  container.appendChild(div);
}

// ── Initialize App ─────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  await checkAuth();
  loadDisasterBanner();
  loadHome();

  // Mobile menu toggle
  document.getElementById('btn-hamburger')?.addEventListener('click', () => {
    document.getElementById('mobile-menu')?.classList.toggle('open');
  });

  // Modal backdrop click
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', e => {
      if (e.target === overlay) closeModal(overlay.id);
    });
  });

  // Role card selection in Signup
  document.querySelectorAll('.role-card').forEach(card => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.role-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      const role = card.dataset.role;
      document.getElementById('signup-role').value = role;

      const orgField = document.getElementById('signup-org-group');
      const aadhaarBadge = document.getElementById('contributor-aadhaar-badge');
      const aadhaarGroup = document.getElementById('signup-aadhaar-group');
      const btnAadhaarOtp = document.getElementById('btn-contributor-send-otp');
      const btnStandardRegister = document.getElementById('btn-standard-register');
      const otpStep = document.getElementById('signup-aadhaar-otp-step');

      // Hide OTP step if user switches role
      if (otpStep) otpStep.classList.add('hidden');

      if (role === 'CONTRIBUTOR') {
        if (orgField) orgField.classList.add('hidden');
        if (aadhaarBadge) aadhaarBadge.classList.remove('hidden');
        if (aadhaarGroup) aadhaarGroup.classList.remove('hidden');
        if (btnAadhaarOtp) btnAadhaarOtp.classList.remove('hidden');
        if (btnStandardRegister) btnStandardRegister.classList.add('hidden');
      } else if (role === 'NGO') {
        if (orgField) orgField.classList.remove('hidden');
        if (aadhaarBadge) aadhaarBadge.classList.add('hidden');
        if (aadhaarGroup) aadhaarGroup.classList.add('hidden');
        if (btnAadhaarOtp) btnAadhaarOtp.classList.add('hidden');
        if (btnStandardRegister) btnStandardRegister.classList.remove('hidden');
      } else { // CONSUMER
        if (orgField) orgField.classList.add('hidden');
        if (aadhaarBadge) aadhaarBadge.classList.add('hidden');
        if (aadhaarGroup) aadhaarGroup.classList.add('hidden');
        if (btnAadhaarOtp) btnAadhaarOtp.classList.add('hidden');
        if (btnStandardRegister) btnStandardRegister.classList.remove('hidden');
      }
    });
  });

  // Forms event listeners
  document.getElementById('form-create-donation')?.addEventListener('submit', handleCreateDonation);
  document.getElementById('form-create-requirement')?.addEventListener('submit', handleCreateRequirement);
  document.getElementById('form-create-campaign')?.addEventListener('submit', handleCreateCampaign);
  document.getElementById('form-create-disaster')?.addEventListener('submit', handleCreateDisaster);

  // Pointer spotlight tracking on cards
  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest?.('.card');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    card.style.setProperty('--my', `${e.clientY - rect.top}px`);
  });
});
