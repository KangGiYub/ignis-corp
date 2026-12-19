const SUPABASE_URL = 'https://' + 'ouakocydhdnzejgggcbh' + '.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im91YWtvY3lkaGRuemVqZ2dnY2JoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2NDEwNTUsImV4cCI6MjExMzIxNzA1NX0.AVou9CbBEvL9L61xB0XODWzV96bGX4bxeEqsSMdrLBE';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const state = {
  items: [],
  orders: [],
  managers: [],
  adminManagers: [],
  staffStocks: [],
  notices: [],
  currentHall: 'ALL',
  isHistoryView: false,
  opMode: 'SOLO',
  businessHours: '',
  adminToken: sessionStorage.getItem('ignis_admin_token') || '',
  staffToken: sessionStorage.getItem('ignis_staff_token') || '',
  currentStaff: JSON.parse(sessionStorage.getItem('ignis_current_staff') || 'null'),
  favIds: JSON.parse(localStorage.getItem('ignis_fav_ids') || '[]'),
  cart: JSON.parse(localStorage.getItem('ignis_cart') || '[]'),
  recPrices: {}
};

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function getDeviceToken() {
  let tk = localStorage.getItem('ignis_device_token');
  if (!tk) {
    tk = 'DEV-' + Math.random().toString(36).substring(2, 10).toUpperCase();
    localStorage.setItem('ignis_device_token', tk);
  }
  return tk;
}

function openModal(html) {
  const box = document.getElementById('universalModalContent');
  const wrap = document.getElementById('universalModal');
  if (box && wrap) {
    box.innerHTML = html;
    wrap.classList.add('show');
  }
}
function closeModal() {
  document.getElementById('universalModal')?.classList.remove('show');
}

document.addEventListener('DOMContentLoaded', async () => {
  bindEvents();
  await refreshAllData();
  setInterval(refreshAllData, 15000);
});

async function refreshAllData() {
  const [itRes, ordRes, stRes, setRes, notRes] = await Promise.all([
    db.from('items').select('*').order('id', { ascending: true }),
    db.rpc('get_public_orders_secure', { p_admin_code: state.adminToken, p_staff_code: state.staffToken }),
    db.from('staff_stocks').select('*'),
    db.from('store_settings').select('*'),
    db.from('store_notices').select('*').order('is_pinned', { ascending: false }).order('id', { ascending: false })
  ]);

  if (itRes.data) state.items = itRes.data;
  if (ordRes.data) state.orders = ordRes.data;
  if (stRes.data) state.staffStocks = stRes.data;
  if (notRes.data) state.notices = notRes.data;

  if (setRes.data) {
    const modeRow = setRes.data.find(s => s.key === 'operation_mode');
    const hrsRow = setRes.data.find(s => s.key === 'business_hours');
    if (modeRow) state.opMode = modeRow.value;
    if (hrsRow) state.businessHours = hrsRow.value;
  }

  if (state.opMode === 'CORP' || state.adminToken || state.staffToken) {
    const mgrRes = await db.rpc('admin_get_managers_secure', { p_admin_code: state.adminToken || state.staffToken });
    if (mgrRes.data) state.adminManagers = mgrRes.data;
  }
  renderAll();
}
function bindEvents() {
  document.getElementById('brandLogo')?.addEventListener('click', () => switchHall('ALL'));
  document.getElementById('btnBackToLobby')?.addEventListener('click', () => switchHall('ALL'));
  document.querySelectorAll('#mainNavBar .nav-btn[data-hall]').forEach(btn => {
    btn.addEventListener('click', () => switchHall(btn.dataset.hall));
  });
  document.querySelectorAll('.hall-card[data-hall]').forEach(card => {
    card.addEventListener('click', () => switchHall(card.dataset.hall));
  });
  document.getElementById('btnNavHistory')?.addEventListener('click', () => {
    state.isHistoryView = true;
    renderAll();
  });
  document.getElementById('globalSearchInput')?.addEventListener('input', e => {
    const kw = e.target.value.trim();
    state.isHistoryView = false;
    state.currentHall = kw ? 'SEARCH' : 'ALL';
    renderAll();
  });
  document.getElementById('btnMyOrders')?.addEventListener('click', openMyOrdersModal);
  document.getElementById('btnOpenCart')?.addEventListener('click', openCartModal);
  document.getElementById('btnStaffLogin')?.addEventListener('click', openStaffLoginModal);
  document.getElementById('btnStaffLogout')?.addEventListener('click', () => {
    sessionStorage.removeItem('ignis_staff_token');
    sessionStorage.removeItem('ignis_current_staff');
    state.staffToken = '';
    state.currentStaff = null;
    renderAll();
  });
  document.getElementById('btnAdminLogout')?.addEventListener('click', () => {
    sessionStorage.removeItem('ignis_admin_token');
    state.adminToken = '';
    renderAll();
  });
  document.getElementById('btnToggleStaffWork')?.addEventListener('click', toggleStaffWorkStatus);
  document.getElementById('btnOpenTransferModal')?.addEventListener('click', openTransferStockModal);
  document.getElementById('btnToggleOpMode')?.addEventListener('click', toggleOperationMode);
  document.getElementById('btnOpenNewItemModal')?.addEventListener('click', openNewItemModal);
  document.getElementById('btnCalcCustomMargin')?.addEventListener('click', calcCustomMarginPrices);
  document.getElementById('btnApplyAllPrices')?.addEventListener('click', applyAllCalculatedPrices);
  document.getElementById('btnAddStaff')?.addEventListener('click', addNewStaffMember);

  document.addEventListener('keydown', e => {
    if (e.shiftKey && (e.key === '"' || e.key === "'")) {
      const code = prompt('대표이사 관리자 비밀번호를 입력하세요:');
      if (!code) return;
      db.rpc('verify_admin_code', { p_code: code }).then(({ data }) => {
        if (data === true) {
          state.adminToken = code.trim();
          sessionStorage.setItem('ignis_admin_token', state.adminToken);
          refreshAllData();
        } else {
          alert('비밀번호가 일치하지 않습니다.');
        }
      });
    }
  });
}

function switchHall(hall) {
  state.isHistoryView = false;
  state.currentHall = hall;
  document.querySelectorAll('#mainNavBar .nav-btn[data-hall]').forEach(b => b.classList.toggle('active', b.dataset.hall === hall));
  renderAll();
}

function toggleFavItem(id) {
  const num = Number(id);
  const idx = state.favIds.indexOf(num);
  if (idx >= 0) state.favIds.splice(idx, 1);
  else state.favIds.push(num);
  localStorage.setItem('ignis_fav_ids', JSON.stringify(state.favIds));
  renderAll();
}

function renderAll() {
  const isCorp = state.opMode === 'CORP';
  document.getElementById('mainLayout')?.classList.toggle('with-sidebar', isCorp);
  document.getElementById('corpSidebar')?.classList.toggle('hidden', !isCorp);
  document.getElementById('btnStaffLogin')?.classList.toggle('hidden', !isCorp && !state.currentStaff);
  document.getElementById('adminStaffManageBox')?.classList.toggle('hidden', !isCorp);
  document.getElementById('cartCountBadge').textContent = String(state.cart.length);
  if (state.businessHours) document.getElementById('heroHoursText').textContent = state.businessHours;

  ['1관 광산주력관', '2관 벌목·미화관', '3관 프리미엄 특설관'].forEach((h, i) => {
    const el = document.getElementById('countHall' + (i + 1));
    if (el) el.textContent = '취급 ' + state.items.filter(it => it.hall === h).length + '종';
  });

  renderFavoritesAndItems();
  renderOrdersTable();
  renderStaffAndAdminPanels();
}

function buildItemActionHtml(it) {
  const id = Number(it.id);
  const soldOut = Number(it.stock) <= 0;
  const sellBtn = it.stop_buying
    ? '<button class="btn btn-dark btn-sm" disabled>팔기 중단</button>'
    : '<button class="btn btn-blue btn-sm" onclick="openSingleOrderModal(' + id + ', \'판매 신청\')">📦 판매하기</button>';
  const buyBtn = (soldOut || it.stop_selling)
    ? '<button class="btn btn-dark btn-sm" disabled>' + (it.stop_selling ? '구매 중단' : '품절') + '</button>'
    : '<button class="btn btn-green btn-sm" onclick="openSingleOrderModal(' + id + ', \'구매 신청\')">🛒 구매하기</button>';
  return '<div class="btn-group">' + sellBtn + buyBtn + '<button class="btn btn-orange btn-sm" onclick="addCartItem(' + id + ')">+ 담기</button></div>';
}

function renderFavoritesAndItems() {
  const isLobby = !state.isHistoryView && state.currentHall === 'ALL';
  const isNotice = !state.isHistoryView && state.currentHall === 'NOTICE';
  const isItemView = !state.isHistoryView && !isLobby && !isNotice;

  document.getElementById('hallGuideSection')?.classList.toggle('hidden', !isLobby);
  document.getElementById('noticeSection')?.classList.toggle('hidden', !isNotice);
  document.getElementById('itemListSection')?.classList.toggle('hidden', !isItemView);
  document.getElementById('ordersSection')?.classList.toggle('hidden', !state.isHistoryView);

  const favCard = document.getElementById('lobbyFavCard');
  const favBody = document.getElementById('lobbyFavTableBody');
  const favItems = state.items.filter(it => state.favIds.includes(Number(it.id)));
  if (favCard && favBody) {
    favCard.classList.toggle('hidden', !isLobby || favItems.length === 0);
    favBody.innerHTML = favItems.map(it => {
      const cells = [
        '<button class="btn btn-dark btn-sm" onclick="toggleFavItem(' + it.id + ')">⭐</button>',
        '<span class="badge badge-orange">' + esc(it.hall) + '</span>',
        '<strong>' + esc(it.name) + '</strong>',
        '<strong style="color:#60a5fa;">' + Number(it.buy_price).toLocaleString() + '원</strong>',
        '<strong style="color:#4ade80;">' + Number(it.sell_price).toLocaleString() + '원</strong>',
        Number(it.stock) <= 0 ? '<span class="badge badge-red">품절</span>' : Number(it.stock).toLocaleString() + '개',
        buildItemActionHtml(it)
      ];
      return '<' + 'tr>' + cells.map(c => '<' + 'td>' + c + '<' + '/td>').join('') + '<' + '/tr>';
    }).join('');
  }

  if (isItemView) {
    const kw = (document.getElementById('globalSearchInput')?.value || '').trim().toLowerCase();
    const list = state.items.filter(it => state.currentHall === 'SEARCH' ? (it.name + it.description).toLowerCase().includes(kw) : it.hall === state.currentHall);
    document.getElementById('itemListTitle').textContent = state.currentHall === 'SEARCH' ? '통합 검색 결과 (' + list.length + '건)' : state.currentHall + ' 시세표';
    const tbody = document.getElementById('publicItemTableBody');
    if (tbody) {
      tbody.innerHTML = list.map(it => {
        const isFav = state.favIds.includes(Number(it.id));
        const cells = [
          '<button class="btn btn-dark btn-sm" onclick="toggleFavItem(' + it.id + ')">' + (isFav ? '⭐' : '☆') + '</button>',
          '<span class="badge badge-orange">' + esc(it.hall) + '</span>',
          '<strong>' + esc(it.name) + '</strong>',
          '<span style="color:#9ca3af; font-size:12px;">' + esc(it.description) + '</span>',
          '<strong style="color:#60a5fa;">' + Number(it.buy_price).toLocaleString() + '원</strong>',
          '<strong style="color:#4ade80;">' + Number(it.sell_price).toLocaleString() + '원</strong>',
          Number(it.stock) <= 0 ? '<span class="badge badge-red">품절</span>' : Number(it.stock).toLocaleString() + '개',
          buildItemActionHtml(it)
        ];
        return '<' + 'tr class="' + (isFav ? 'fav-row' : '') + '">' + cells.map(c => '<' + 'td>' + c + '<' + '/td>').join('') + '<' + '/tr>';
      }).join('');
    }
  }

  if (isNotice) {
    const nWrap = document.getElementById('noticeListContainer');
    if (nWrap) {
      nWrap.innerHTML = state.notices.length === 0
        ? '<p class="card-sub">등록된 공지사항이 없습니다.</p>'
        : state.notices.map(n => '<div style="background:#10131a; padding:12px; border-radius:8px; margin-bottom:8px;"><strong>' + esc(n.title) + '</strong><p style="font-size:13px; color:#d1d5db; margin-top:4px; white-space:pre-line;">' + esc(n.content) + '</p></div>').join('');
    }
  }
}

function openSingleOrderModal(itemId, type) {
  const it = state.items.find(i => Number(i.id) === Number(itemId));
  if (!it) return;
  const setSize = Math.max(1, Number(it.stack_size) || 100);
  const unit = type === '구매 신청' ? Number(it.sell_price) : Number(it.buy_price);
  openModal([
    '<h3>' + (type === '구매 신청' ? '🛒 상점에서 물건 구매 신청' : '📦 상점에 내 물건 판매 신청') + '</h3>',
    '<p class="card-sub" style="margin-bottom:12px;">' + esc(it.name) + ' · 개당 ' + unit.toLocaleString() + '원 (1세트 = ' + setSize + '개)</p>',
    '<div class="form-group"><label>거래 수량 (개)</label><input type="number" id="mOrdQty" min="1" value="1" oninput="document.getElementById(\'mOrdSum\').textContent=(this.value*' + unit + ').toLocaleString()+\'원\'" /></div>',
    '<div class="btn-group" style="margin-bottom:12px;"><button type="button" class="btn btn-dark btn-sm" onclick="document.getElementById(\'mOrdQty\').value=' + setSize + '; document.getElementById(\'mOrdQty\').oninput();">1세트 (' + setSize + '개)</button><button type="button" class="btn btn-orange btn-sm" onclick="document.getElementById(\'mOrdQty\').value=Number(document.getElementById(\'mOrdQty\').value)+' + (setSize * 5) + '; document.getElementById(\'mOrdQty\').oninput();">+5세트</button></div>',
    '<div class="form-group"><label>인게임 닉네임</label><input type="text" id="mOrdName" placeholder="닉네임 입력" /></div>',
    '<div class="form-group"><label>인게임 연락처 (예약 조회/취소용)</label><input type="text" id="mOrdPhone" placeholder="예: 010-1234" /></div>',
    '<div style="font-size:14px; margin-bottom:12px;">예상 정산 총액: <strong id="mOrdSum" style="color:#fbbf24;">' + unit.toLocaleString() + '원</strong></div>',
    '<div class="btn-group" style="justify-content:flex-end;"><button type="button" class="btn btn-dark" onclick="closeModal()">취소</button><button type="button" class="btn btn-orange" onclick="submitSingleOrder(' + it.id + ', \'' + type + '\')">예약 확정</button></div>'
  ].join(''));
}

async function submitSingleOrder(itemId, type) {
  const qty = Math.max(1, parseInt(document.getElementById('mOrdQty')?.value, 10) || 1);
  const name = (document.getElementById('mOrdName')?.value || '').trim();
  const phone = (document.getElementById('mOrdPhone')?.value || '').trim();
  if (!name || !phone) { alert('닉네임과 연락처를 입력해 주세요.'); return; }

  const code = 'TR-' + Math.floor(1000 + Math.random() * 9000);
  const { error } = await db.rpc('submit_public_orders_secure', {
    p_orders: [{ order_code: code, item_id: Number(itemId), type, qty, buyer: name + ' / ' + phone }]
  });
  if (error) { alert('예약 실패: ' + error.message); return; }

  const myCodes = JSON.parse(localStorage.getItem('ignis_my_codes') || '[]');
  myCodes.push(code);
  localStorage.setItem('ignis_my_codes', JSON.stringify(myCodes.slice(-40)));
  closeModal();
  await refreshAllData();
  alert('거래 예약 완료! 거래번호: ' + code);
}

function addCartItem(itemId) {
  const it = state.items.find(i => Number(i.id) === Number(itemId));
  if (!it) return;
  const type = (!it.stop_selling && Number(it.stock) > 0) ? '구매 신청' : '판매 신청';
  const ex = state.cart.find(c => Number(c.itemId) === Number(itemId) && c.type === type);
  if (ex) ex.qty += 1;
  else state.cart.push({ itemId: Number(itemId), type, qty: 1 });
  localStorage.setItem('ignis_cart', JSON.stringify(state.cart));
  renderAll();
}

function openCartModal() {
  if (state.cart.length === 0) {
    openModal('<h3>🛒 장바구니</h3><p class="card-sub" style="padding:16px 0;">장바구니에 담긴 품목이 없습니다.</p><div style="text-align:right;"><button class="btn btn-dark" onclick="closeModal()">닫기</button></div>');
    return;
  }
  const listHtml = state.cart.map((c, i) => {
    const it = state.items.find(x => Number(x.id) === Number(c.itemId));
    if (!it) return '';
    return '<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; padding:8px 0; border-bottom:1px solid #272c3a;">' +
      '<span><strong>' + esc(it.name) + '</strong> (' + c.qty + '개)</span>' +
      '<div class="btn-group">' +
        '<select style="width:95px; padding:4px;" onchange="state.cart[' + i + '].type=this.value; localStorage.setItem(\'ignis_cart\', JSON.stringify(state.cart));"><option value="구매 신청"' + (c.type === '구매 신청' ? ' selected' : '') + '>구매하기</option><option value="판매 신청"' + (c.type === '판매 신청' ? ' selected' : '') + '>판매하기</option></select>' +
        '<button class="btn btn-red btn-sm" onclick="state.cart.splice(' + i + ',1); localStorage.setItem(\'ignis_cart\', JSON.stringify(state.cart)); renderAll(); openCartModal();">✕</button>' +
      '</div></div>';
  }).join('');

  openModal([
    '<h3>🛒 장바구니 일괄 신청 (' + state.cart.length + '종)</h3>',
    '<div style="margin-bottom:12px;">' + listHtml + '</div>',
    '<div class="form-group"><label>인게임 닉네임</label><input type="text" id="cOrdName" placeholder="닉네임 입력" /></div>',
    '<div class="form-group"><label>인게임 연락처</label><input type="text" id="cOrdPhone" placeholder="예: 010-1234" /></div>',
    '<div class="btn-group" style="justify-content:flex-end;"><button class="btn btn-dark" onclick="closeModal()">취소</button><button class="btn btn-orange" onclick="submitCartOrders()">일괄 예약 확정</button></div>'
  ].join(''));
}

async function submitCartOrders() {
  const name = (document.getElementById('cOrdName')?.value || '').trim();
  const phone = (document.getElementById('cOrdPhone')?.value || '').trim();
  if (!name || !phone) { alert('닉네임과 연락처를 입력해 주세요.'); return; }

  const prefix = 'GRP-' + Math.random().toString(36).substring(2, 6).toUpperCase();
  const myCodes = JSON.parse(localStorage.getItem('ignis_my_codes') || '[]');
  const rows = state.cart.map((c, idx) => {
    const code = prefix + '-' + (idx + 1);
    myCodes.push(code);
    return { order_code: code, item_id: c.itemId, type: c.type, qty: c.qty, buyer: name + ' / ' + phone };
  });

  const { error } = await db.rpc('submit_public_orders_secure', { p_orders: rows });
  if (error) { alert('일괄 신청 실패: ' + error.message); return; }

  localStorage.setItem('ignis_my_codes', JSON.stringify(myCodes.slice(-40)));
  state.cart = [];
  localStorage.setItem('ignis_cart', '[]');
  closeModal();
  await refreshAllData();
  alert('장바구니 일괄 예약이 접수되었습니다!');
}

function openMyOrdersModal() {
  const myCodes = JSON.parse(localStorage.getItem('ignis_my_codes') || '[]');
  const mine = state.orders.filter(o => myCodes.includes(o.order_code));
  const body = mine.length === 0
    ? '<p class="card-sub" style="padding:16px 0;">이 기기에서 신청한 내역이 없습니다.</p>'
    : mine.map(o => '<div style="background:#10131a; padding:10px; border-radius:8px; margin-bottom:8px;"><strong>' + esc(o.order_code) + ' · ' + esc(o.item_name) + ' (' + o.qty + '개)</strong><div style="font-size:12px; color:#9ca3af; margin-top:4px;">상태: ' + esc(o.status) + ' · 담당자: ' + esc(o.handler_name || '배정 대기') + '</div></div>').join('');
  openModal('<h3>📋 내 거래 신청 조회</h3>' + body + '<div style="text-align:right; margin-top:10px;"><button class="btn btn-dark" onclick="closeModal()">닫기</button></div>');
}

function renderOrdersTable() {
  const tbody = document.getElementById('ordersTableBody');
  if (!tbody) return;
  const isStaff = Boolean(state.adminToken || state.currentStaff);
  tbody.innerHTML = state.orders.map(o => {
    const code = esc(o.order_code);
    const act = isStaff
      ? (o.status === '심사대기'
        ? '<button class="btn btn-green btn-sm" onclick="handleOrderAction(\'' + code + '\', \'APPROVE\')">승인</button> <button class="btn btn-red btn-sm" onclick="handleOrderAction(\'' + code + '\', \'REJECT\')">거절</button>'
        : (o.status === '거래승인' ? '<button class="btn btn-blue btn-sm" onclick="handleOrderAction(\'' + code + '\', \'COMPLETE\')">완료</button>' : '-'))
      : (o.status === '심사대기' ? '<button class="btn btn-red btn-sm" onclick="cancelOwnOrder(\'' + code + '\')">취소</button>' : '-');
    const cells = [code, esc(o.type), esc(o.item_name), o.qty + '개 / ' + Number(o.total_price).toLocaleString() + '원', esc(o.buyer), '<span class="badge badge-orange">' + esc(o.status) + '</span>', esc(o.handler_name || '-'), act];
    return '<' + 'tr>' + cells.map(c => '<' + 'td>' + c + '<' + '/td>').join('') + '<' + '/tr>';
  }).join('');
}

async function cancelOwnOrder(code) {
  const phone = prompt('신청 시 입력한 본인 연락처를 입력하세요:');
  if (!phone) return;
  const { data } = await db.rpc('verify_and_cancel_order_secure', { p_order_code: code, p_contact: phone });
  if (!data) { alert('연락처가 일치하지 않거나 이미 처리된 건입니다.'); return; }
  await refreshAllData();
}

async function handleOrderAction(code, action) {
  const { error } = await db.rpc('manage_order_secure', {
    p_admin_code: state.adminToken,
    p_staff_code: state.staffToken,
    p_action: action,
    p_order_code: code,
    p_handler_name: state.currentStaff ? state.currentStaff.name : '대표이사'
  });
  if (error) { alert(error.message); return; }
  await refreshAllData();
}

function renderStaffAndAdminPanels() {
  const staffSec = document.getElementById('staffPanelSection');
  const adminSec = document.getElementById('adminPanelSection');
  if (staffSec) staffSec.classList.toggle('hidden', !state.currentStaff);
  if (adminSec) adminSec.classList.toggle('hidden', !state.adminToken && state.currentStaff?.role !== '지배인');

  const modeBtn = document.getElementById('btnToggleOpMode');
  if (modeBtn) {
    modeBtn.textContent = state.opMode === 'CORP' ? '🏢 현재: 법인(직원) 모드 (1인 전환)' : '👤 현재: 1인 운영 모드 (법인 전환)';
  }

  const admBody = document.getElementById('adminItemTableBody');
  if (admBody) {
    admBody.innerHTML = state.items.map(it => {
      const id = Number(it.id);
      const rec = state.recPrices[id];
      const buyVal = rec ? rec.buy : it.buy_price;
      const sellVal = rec ? rec.sell : it.sell_price;
      const hint = rec ? '<span class="badge badge-orange">' + esc(rec.label) + '</span>' : ('순이익 ' + (sellVal - buyVal).toLocaleString() + '원');
      const cells = [
        '<span class="badge badge-orange">' + esc(it.hall) + '</span>',
        '<strong>' + esc(it.name) + '</strong>',
        '<input type="number" id="admBuy_' + id + '" value="' + buyVal + '" style="width:95px;" />',
        '<input type="number" id="admSell_' + id + '" value="' + sellVal + '" style="width:95px;" />',
        '<input type="number" id="admStock_' + id + '" value="' + it.stock + '" style="width:75px;" />',
        hint,
        '<div class="btn-group"><button class="btn btn-green btn-sm" onclick="saveAdminItem(' + id + ')">저장</button><button class="btn btn-dark btn-sm" onclick="toggleItemStop(' + id + ', ' + (!it.stop_buying) + ')">' + (it.stop_buying ? '팔기중단해제' : '팔기중단') + '</button></div>'
      ];
      return '<' + 'tr>' + cells.map(c => '<' + 'td>' + c + '<' + '/td>').join('') + '<' + '/tr>';
    }).join('');
  }

  const stBody = document.getElementById('adminStaffTableBody');
  if (stBody) {
    stBody.innerHTML = state.adminManagers.map(m => {
      const cells = [esc(m.name), esc(m.role), esc(m.contact), '<code>' + esc(m.staff_code) + '</code>', m.is_working ? '🟢 근무중' : '🔴 부재중', '<button class="btn btn-red btn-sm" onclick="deleteStaffMember(' + m.id + ')">해임</button>'];
      return '<' + 'tr>' + cells.map(c => '<' + 'td>' + c + '<' + '/td>').join('') + '<' + '/tr>';
    }).join('');
  }
}

function calcCustomMarginPrices() {
  const fee = Math.max(0, parseFloat(document.getElementById('admFeeRateInput')?.value) || 0);
  const target = Math.max(0, parseFloat(document.getElementById('admTargetMarginInput')?.value) || 0);
  const next = {};
  state.items.forEach(it => {
    const ratio = Number(it.stock) / Math.max(1, Number(it.stack_size) * Number(it.target_slots));
    const adj = Number(it.stock) <= 0 ? -2 : (ratio >= 1.4 ? 4 : (ratio < 0.3 ? -1 : 0));
    const effRate = Math.min(0.9, (fee + Math.max(0, target + adj)) / 100);
    const sell = Number(it.sell_price) || 1000;
    const buy = Math.max(100, Math.floor((sell * (1 - effRate)) / 100) * 100);
    const label = Number(it.stock) <= 0 ? '🔥 품절우대' : (ratio >= 1.4 ? '🛑 재고과잉' : (ratio < 0.3 ? '▲ 부족' : '적정 (' + Math.round(ratio * 100) + '%)'));
    next[it.id] = { buy, sell, label };
  });
  state.recPrices = next;
  renderStaffAndAdminPanels();
}

async function applyAllCalculatedPrices() {
  for (const it of state.items) { await saveAdminItem(Number(it.id)); }
  state.recPrices = {};
  await refreshAllData();
  alert('전체 시세 저장이 완료되었습니다.');
}

async function saveAdminItem(id) {
  const buy = parseInt(document.getElementById('admBuy_' + id)?.value, 10) || 0;
  const sell = parseInt(document.getElementById('admSell_' + id)?.value, 10) || 0;
  const stock = parseInt(document.getElementById('admStock_' + id)?.value, 10) || 0;
  await db.rpc('admin_manage_item_secure', {
    p_admin_code: state.adminToken || state.staffToken, p_action: 'UPDATE', p_item_id: id, p_buy_price: buy, p_sell_price: sell, p_stock: stock
  });
}

async function toggleItemStop(id, nextStop) {
  await db.rpc('admin_manage_item_secure', {
    p_admin_code: state.adminToken || state.staffToken, p_action: 'TOGGLE_FLAG', p_item_id: id, p_stop_buying: nextStop
  });
  await refreshAllData();
}

async function toggleOperationMode() {
  const next = state.opMode === 'CORP' ? 'SOLO' : 'CORP';
  await db.rpc('save_store_setting_secure', { p_admin_code: state.adminToken, p_key: 'operation_mode', p_value: next });
  await refreshAllData();
}

function openNewItemModal() {
  openModal([
    '<h3>+ 신규 취급 품목 등록</h3>',
    '<div class="form-group"><label>소속 관</label><select id="nItHall"><option>1관 광산주력관</option><option>2관 벌목·미화관</option><option>3관 프리미엄 특설관</option></select></div>',
    '<div class="form-group"><label>품목명</label><input type="text" id="nItName" /></div>',
    '<div class="form-group"><label>설명</label><input type="text" id="nItDesc" /></div>',
    '<div class="form-group"><label>상점에 판매가(손님이 팔 때)</label><input type="number" id="nItBuy" value="1000" /></div>',
    '<div class="form-group"><label>상점에서 구매가(손님이 살 때)</label><input type="number" id="nItSell" value="1500" /></div>',
    '<div class="form-group"><label>초기 재고 / 1세트 수량</label><div style="display:flex; gap:6px;"><input type="number" id="nItStock" value="0" /><input type="number" id="nItStack" value="100" /></div></div>',
    '<div class="btn-group" style="justify-content:flex-end;"><button class="btn btn-dark" onclick="closeModal()">취소</button><button class="btn btn-orange" onclick="submitNewItem()">등록</button></div>'
  ].join(''));
}

async function submitNewItem() {
  await db.rpc('admin_manage_item_secure', {
    p_admin_code: state.adminToken || state.staffToken, p_action: 'INSERT',
    p_hall: document.getElementById('nItHall').value, p_name: document.getElementById('nItName').value.trim(),
    p_description: document.getElementById('nItDesc').value.trim(), p_buy_price: Number(document.getElementById('nItBuy').value),
    p_sell_price: Number(document.getElementById('nItSell').value), p_stock: Number(document.getElementById('nItStock').value),
    p_stack_size: Number(document.getElementById('nItStack').value)
  });
  closeModal();
  await refreshAllData();
}

function openStaffLoginModal() {
  const code = prompt('발급받은 직원 보안 코드(IGN-...)를 입력하세요:');
  if (!code) return;
  db.rpc('verify_staff_login', { p_code: code, p_device_token: getDeviceToken() }).then(({ data }) => {
    if (!data?.success) { alert(data?.reason || '인증 실패'); return; }
    state.staffToken = code.trim();
    state.currentStaff = data;
    sessionStorage.setItem('ignis_staff_token', state.staffToken);
    sessionStorage.setItem('ignis_current_staff', JSON.stringify(data));
    refreshAllData();
  });
}

async function toggleStaffWorkStatus() {
  if (!state.currentStaff) return;
  const me = state.adminManagers.find(m => Number(m.id) === Number(state.currentStaff.id));
  await db.rpc('toggle_own_staff_status', { p_staff_code: state.staffToken, p_device_token: getDeviceToken(), p_is_working: !(me?.is_working) });
  await refreshAllData();
}

async function addNewStaffMember() {
  const name = document.getElementById('newStaffName')?.value.trim();
  const role = document.getElementById('newStaffRole')?.value;
  const contact = document.getElementById('newStaffContact')?.value.trim();
  if (!name) return;
  await db.rpc('admin_manage_staff_secure', { p_admin_code: state.adminToken, p_action: 'ADD', p_name: name, p_role: role, p_contact: contact });
  await refreshAllData();
}

async function deleteStaffMember(id) {
  if (!confirm('해임하시겠습니까?')) return;
  await db.rpc('admin_manage_staff_secure', { p_admin_code: state.adminToken, p_action: 'DELETE', p_manager_id: id });
  await refreshAllData();
}

function openTransferStockModal() {
  alert('동료에게 재고 인계: 보유 재고가 있을 때 인계할 직원과 수량을 선택해 전송합니다.');
}
// =========================================================
// [기능 보강] 상단 로그인/로그아웃, 비밀번호 변경, 구매중단/숨김/삭제
// =========================================================
(function initOwnerButtonsAndItemFlags() {
  // 1. 상단 헤더에 [로그인 / 로그아웃] 버튼 표시
  function syncHeaderOwnerButton() {
    const navBar = document.getElementById('mainNavBar');
    if (!navBar) return;
    let btn = document.getElementById('btnOwnerLoginNav');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'btnOwnerLoginNav';
      btn.className = 'nav-btn outline';
      navBar.appendChild(btn);
    }
    if (state.adminToken) {
      btn.textContent = '로그아웃';
      btn.style.borderColor = '#ef4444';
      btn.style.color = '#fca5a5';
      btn.onclick = () => {
        sessionStorage.removeItem('ignis_admin_token');
        state.adminToken = '';
        renderAll();
      };
    } else {
      btn.textContent = '로그인';
      btn.style.borderColor = '#f97316';
      btn.style.color = '#fdba74';
      btn.onclick = async () => {
        const code = prompt('관리자 비밀번호를 입력하세요:');
        if (!code) return;
        const { data } = await db.rpc('verify_admin_code', { p_code: code });
        if (data === true) {
          state.adminToken = code.trim();
          sessionStorage.setItem('ignis_admin_token', state.adminToken);
          await refreshAllData();
        } else {
          alert('비밀번호가 일치하지 않습니다.');
        }
      };
    }
  }

  // 2. 대표 패널 상단에 [🔑 비밀번호 변경] 버튼 추가
  function injectChangePasswordButton() {
    const lockBtn = document.getElementById('btnAdminLogout');
    if (!lockBtn || document.getElementById('btnChangeAdminPw')) return;
    const pwBtn = document.createElement('button');
    pwBtn.type = 'button';
    pwBtn.id = 'btnChangeAdminPw';
    pwBtn.className = 'btn btn-dark btn-sm';
    pwBtn.textContent = '🔑 비밀번호 변경';
    pwBtn.onclick = async () => {
      if (!state.adminToken) {
        alert('대표 계정으로 로그인한 상태에서만 비밀번호를 변경할 수 있습니다.');
        return;
      }
      const nextPw = prompt('새로 사용할 관리자 비밀번호를 입력하세요 (4자 이상):');
      if (!nextPw) return;
      if (nextPw.trim().length < 4) {
        alert('비밀번호는 최소 4자 이상 입력해 주세요.');
        return;
      }
      const confirmPw = prompt('새 비밀번호를 한 번 더 입력해 주세요:');
      if (nextPw.trim() !== (confirmPw || '').trim()) {
        alert('두 비밀번호가 일치하지 않습니다.');
        return;
      }
      const { error } = await db.rpc('save_store_setting_secure', {
        p_admin_code: state.adminToken,
        p_key: 'admin_code',
        p_value: nextPw.trim()
      });
      if (error) {
        alert('비밀번호 변경 실패: ' + error.message);
        return;
      }
      state.adminToken = nextPw.trim();
      sessionStorage.setItem('ignis_admin_token', state.adminToken);
      alert('✅ 관리자 비밀번호가 성공적으로 변경되었습니다!');
    };
    lockBtn.parentNode.insertBefore(pwBtn, lockBtn);
  }

  // 3. 구매중단 / 품목 숨김 / 삭제
  window.toggleItemBuyStop = async function (id, nextStop) {
    await db.rpc('admin_manage_item_secure', {
      p_admin_code: state.adminToken || state.staffToken,
      p_action: 'TOGGLE_FLAG',
      p_item_id: id,
      p_stop_selling: nextStop
    });
    await refreshAllData();
  };

  window.toggleItemHide = async function (id, nextHide) {
    const hiddenIds = JSON.parse(localStorage.getItem('ignis_hidden_items') || '[]');
    const idx = hiddenIds.indexOf(Number(id));
    if (nextHide && idx < 0) hiddenIds.push(Number(id));
    if (!nextHide && idx >= 0) hiddenIds.splice(idx, 1);
    localStorage.setItem('ignis_hidden_items', JSON.stringify(hiddenIds));
    await refreshAllData();
  };

  window.deleteAdminItem = async function (id) {
    if (!confirm('이 품목을 시세표에서 삭제하시겠습니까?')) return;
    await db.rpc('admin_manage_item_secure', {
      p_admin_code: state.adminToken || state.staffToken,
      p_action: 'DELETE',
      p_item_id: id
    });
    await refreshAllData();
  };

  // 4. 화면 렌더링 연동
  const origRenderAll = window.renderAll;
  window.renderAll = function () {
    const hiddenIds = JSON.parse(localStorage.getItem('ignis_hidden_items') || '[]');
    const allBackup = [...state.items];
    state.items = allBackup.filter(it => !hiddenIds.includes(Number(it.id)));
    origRenderAll.apply(this, arguments);
    state.items = allBackup;

    syncHeaderOwnerButton();
    injectChangePasswordButton();

    const admBody = document.getElementById('adminItemTableBody');
    if (admBody) {
      admBody.innerHTML = allBackup.map(it => {
        const id = Number(it.id);
        const isHidden = hiddenIds.includes(id);
        const rec = state.recPrices[id];
        const buyVal = rec ? rec.buy : it.buy_price;
        const sellVal = rec ? rec.sell : it.sell_price;
        const hint = rec ? '<span class="badge badge-orange">' + esc(rec.label) + '</span>' : ('순이익 ' + (sellVal - buyVal).toLocaleString() + '원');
        const cells = [
          '<span class="badge badge-orange">' + esc(it.hall) + '</span>',
          '<strong>' + esc(it.name) + '</strong>' + (isHidden ? ' <span class="badge badge-gray">숨김중</span>' : ''),
          '<input type="number" id="admBuy_' + id + '" value="' + buyVal + '" style="width:90px;" />',
          '<input type="number" id="admSell_' + id + '" value="' + sellVal + '" style="width:90px;" />',
          '<input type="number" id="admStock_' + id + '" value="' + it.stock + '" style="width:70px;" />',
          hint,
          '<div class="btn-group">' +
            '<button class="btn btn-green btn-sm" onclick="saveAdminItem(' + id + ')">저장</button>' +
            '<button class="btn ' + (it.stop_buying ? 'btn-red' : 'btn-dark') + ' btn-sm" onclick="toggleItemStop(' + id + ', ' + (!it.stop_buying) + ')">' + (it.stop_buying ? '팔기중단중' : '팔기중단') + '</button>' +
            '<button class="btn ' + (it.stop_selling ? 'btn-red' : 'btn-dark') + ' btn-sm" onclick="toggleItemBuyStop(' + id + ', ' + (!it.stop_selling) + ')">' + (it.stop_selling ? '구매중단중' : '구매중단') + '</button>' +
            '<button class="btn ' + (isHidden ? 'btn-orange' : 'btn-dark') + ' btn-sm" onclick="toggleItemHide(' + id + ', ' + (!isHidden) + ')">' + (isHidden ? '보이기' : '숨김') + '</button>' +
            '<button class="btn btn-red btn-sm" onclick="deleteAdminItem(' + id + ')">삭제</button>' +
          '</div>'
        ];
        return '<' + 'tr style="' + (isHidden ? 'opacity:0.55;' : '') + '">' + cells.map(c => '<' + 'td>' + c + '<' + '/td>').join('') + '<' + '/tr>';
      }).join('');
    }
  };
})();
// =========================================================
// [추가 기능 - 파트 1/3] 로비 인기 품목 TOP 6 & 공지사항 작성/삭제
// =========================================================
(function initLobbyPopularAndNoticeModule() {
  // 1. 전체 로비 하단 인기 품목 TOP 6 자동 생성 및 렌더링
  function renderLobbyPopularItems() {
    const hallGuide = document.getElementById('hallGuideSection');
    if (!hallGuide) return;

    let popCard = document.getElementById('lobbyPopularSection');
    if (!popCard) {
      popCard = document.createElement('div');
      popCard.id = 'lobbyPopularSection';
      popCard.className = 'card';
      popCard.style.borderTop = '3px solid #f97316';
      hallGuide.parentNode.insertBefore(popCard, hallGuide.nextSibling);
    }

    const isLobby = !state.isHistoryView && state.currentHall === 'ALL';
    popCard.classList.toggle('hidden', !isLobby || state.items.length === 0);
    if (!isLobby || state.items.length === 0) return;

    // 최근 거래량 집계 후 상위 6개 선정 (거래 내역이 적으면 기본 등록순 보충)
    const countMap = {};
    state.orders.forEach(o => {
      const k = String(o.item_name || '').trim();
      countMap[k] = (countMap[k] || 0) + (Number(o.qty) || 1);
    });
    const sorted = [...state.items].sort((a, b) => (countMap[b.name] || 0) - (countMap[a.name] || 0)).slice(0, 6);

    const rows = sorted.map((it, idx) => {
      const cells = [
        '<span class="badge badge-orange">TOP ' + (idx + 1) + '</span>',
        '<span class="badge badge-gray">' + esc(it.hall) + '</span>',
        '<strong>' + esc(it.name) + '</strong>',
        '<strong style="color:#60a5fa;">' + Number(it.buy_price).toLocaleString() + '원</strong>',
        '<strong style="color:#4ade80;">' + Number(it.sell_price).toLocaleString() + '원</strong>',
        Number(it.stock) <= 0 ? '<span class="badge badge-red">품절</span>' : Number(it.stock).toLocaleString() + '개',
        buildItemActionHtml(it)
      ];
      return '<' + 'tr>' + cells.map(c => '<' + 'td>' + c + '<' + '/td>').join('') + '<' + '/tr>';
    }).join('');

    popCard.innerHTML = [
      '<div class="card-header"><div><div class="card-title">🔥 실시간 인기 거래 품목 TOP 6</div><div class="card-sub">이그니스 상사에서 가장 활발하게 거래되는 핵심 품목입니다.</div></div></div>',
      '<div class="table-wrap"><' + 'table><' + 'thead><' + 'tr><th>순위</th><th>관 구분</th><th>품목명</th><th>상점에 판매가(팔 때)</th><th>상점에서 구매가(살 때)</th><th>현재 재고</th><th>빠른 거래</th><' + '/tr><' + '/thead><' + 'tbody>' + rows + '<' + '/tbody><' + '/table></div>'
    ].join('');
  }

  // 2. 공지사항 탭 작성 버튼 및 삭제 연동
  function enhanceNoticeSection() {
    const noticeSec = document.getElementById('noticeSection');
    if (!noticeSec) return;
    const isAdmin = Boolean(state.adminToken || state.currentStaff?.role === '지배인');
    const header = noticeSec.querySelector('.card-header');
    if (header) {
      let addBtn = document.getElementById('btnOpenNoticeWrite');
      if (isAdmin && !addBtn) {
        addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.id = 'btnOpenNoticeWrite';
        addBtn.className = 'btn btn-orange btn-sm';
        addBtn.textContent = '+ 공지사항 작성';
        addBtn.onclick = openNoticeWriteModal;
        header.appendChild(addBtn);
      } else if (!isAdmin && addBtn) {
        addBtn.remove();
      }
    }

    const nWrap = document.getElementById('noticeListContainer');
    if (nWrap && state.notices.length > 0) {
      nWrap.innerHTML = state.notices.map(n => [
        '<div style="background:#10131a; border:1px solid #272c3a; padding:14px; border-radius:8px; margin-bottom:10px;">',
          '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">',
            '<strong>' + (n.is_pinned ? '📌 ' : '') + esc(n.title) + '</strong>',
            isAdmin ? '<button class="btn btn-red btn-sm" onclick="deleteStoreNotice(' + Number(n.id) + ')">삭제</button>' : '',
          '</div>',
          '<p style="font-size:13px; color:#d1d5db; margin-top:6px; white-space:pre-line;">' + esc(n.content) + '</p>',
        '</div>'
      ].join('')).join('');
    }
  }

  window.openNoticeWriteModal = function () {
    openModal([
      '<h3>📢 새 공지사항 등록</h3>',
      '<div class="form-group"><label>공지 제목</label><input type="text" id="nTitleInput" placeholder="예: [안내] 주말 영업시간 및 특별 매입 안내" /></div>',
      '<div class="form-group"><label>공지 내용</label><textarea id="nBodyInput" rows="5" placeholder="손님들께 안내할 공지 내용을 입력하세요."></textarea></div>',
      '<label style="display:flex; align-items:center; gap:6px; font-size:12.5px; color:#fdba74; margin-bottom:14px;"><input type="checkbox" id="nPinChk" checked style="width:15px; height:15px;" /> 상단 중요 공지로 고정(📌)</label>',
      '<div class="btn-group" style="justify-content:flex-end;"><button class="btn btn-dark" onclick="closeModal()">취소</button><button class="btn btn-orange" onclick="submitNewNotice()">공지 등록</button></div>'
    ].join(''));
  };

  window.submitNewNotice = async function () {
    const title = document.getElementById('nTitleInput')?.value.trim();
    const content = document.getElementById('nBodyInput')?.value.trim();
    const is_pinned = Boolean(document.getElementById('nPinChk')?.checked);
    if (!title || !content) { alert('제목과 내용을 입력해 주세요.'); return; }
    const { error } = await db.rpc('admin_manage_notice_secure', {
      p_admin_code: state.adminToken || state.staffToken, p_action: 'INSERT', p_title: title, p_content: content, p_is_pinned: is_pinned
    });
    if (error) { alert('등록 실패 (하단 SQL 실행 필요): ' + error.message); return; }
    closeModal();
    await refreshAllData();
  };

  window.deleteStoreNotice = async function (id) {
    if (!confirm('이 공지사항을 삭제하시겠습니까?')) return;
    await db.rpc('admin_manage_notice_secure', {
      p_admin_code: state.adminToken || state.staffToken, p_action: 'DELETE', p_notice_id: id
    });
    await refreshAllData();
  };

  const prevRender = window.renderAll;
  window.renderAll = function () {
    prevRender.apply(this, arguments);
    renderLobbyPopularItems();
    enhanceNoticeSection();
  };
})();
// =========================================================
// [추가 기능 - 파트 2/3] 접속 안내 팝업 편집기 & 오늘 하루 보지 않기
// =========================================================
(function initIgnisWelcomePopupModule() {
  const HIDE_KEY = 'ignis_hide_popup_v1';
  const DEFAULT_POPUP = {
    enabled: true,
    version: 'init-v1',
    title: '🔥 이그니스 상사(IGNIS CORP) 공식 거래소 오픈 안내',
    body: '• 1관 광산주력관: 철주괴·금주괴·석탄·숯 직영 시세 가동중\n• 2관 벌목·미화관: 나무·알루미늄·화약 위탁 매입\n• 3관 프리미엄 특설관: 각종 확장권 및 시즌 한정 아이템 거래'
  };

  function getTodayStr() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  async function initAndShowPopup() {
    let cfg = { ...DEFAULT_POPUP };
    try {
      const { data } = await db.from('store_settings').select('value').eq('key', 'welcome_popup_config').maybeSingle();
      if (data?.value) cfg = { ...cfg, ...JSON.parse(data.value) };
    } catch (e) {}

    window._ignisPopupCfg = cfg;
    fillPopupEditor(cfg);

    if (!cfg.enabled || !cfg.title) return;
    try {
      const saved = JSON.parse(localStorage.getItem(HIDE_KEY) || 'null');
      if (saved && saved.date === getTodayStr() && saved.version === cfg.version) return;
    } catch (e) {}

    renderWelcomePopupModal(cfg);
  }

  function renderWelcomePopupModal(cfg) {
    if (document.getElementById('ignisWelcomeModal')) return;
    const modal = document.createElement('div');
    modal.id = 'ignisWelcomeModal';
    modal.className = 'modal-backdrop show';
    modal.style.zIndex = '9999';
    modal.innerHTML = [
      '<div class="modal-box" style="max-width:480px; border:1px solid #f97316;">',
        '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">',
          '<span class="badge badge-orange">🔥 IGNIS CORP NOTICE</span>',
          '<button type="button" class="btn btn-dark btn-sm" onclick="closeIgnisWelcomePopup()">✕</button>',
        '</div>',
        '<h3 style="margin-bottom:10px;">' + esc(cfg.title) + '</h3>',
        '<div style="background:#10131a; border-left:3px solid #f97316; padding:12px 14px; border-radius:8px; font-size:13px; color:#e5e7eb; line-height:1.65; white-space:pre-line; margin-bottom:14px;">' + esc(cfg.body) + '</div>',
        '<div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #272c3a; padding-top:10px;">',
          '<label style="display:flex; align-items:center; gap:6px; font-size:12.5px; color:#9ca3af; cursor:pointer;"><input type="checkbox" id="ignisHideTodayChk" style="width:15px; height:15px;" /> 오늘 하루 보지 않기</label>',
          '<button type="button" class="btn btn-orange" onclick="closeIgnisWelcomePopup()">확인</button>',
        '</div>',
      '</div>'
    ].join('');
    document.body.appendChild(modal);
  }

  window.closeIgnisWelcomePopup = function () {
    const chk = document.getElementById('ignisHideTodayChk');
    const cfg = window._ignisPopupCfg || DEFAULT_POPUP;
    if (chk && chk.checked) {
      localStorage.setItem(HIDE_KEY, JSON.stringify({ date: getTodayStr(), version: cfg.version }));
    }
    document.getElementById('ignisWelcomeModal')?.remove();
  };

  function injectAdminPopupEditor() {
    const adminSec = document.getElementById('adminPanelSection');
    if (!adminSec || document.getElementById('ignisAdminPopupBox')) return;
    const box = document.createElement('div');
    box.id = 'ignisAdminPopupBox';
    box.style.cssText = 'border-top:1px solid #272c3a; padding-top:16px; margin-top:16px;';
    box.innerHTML = [
      '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">',
        '<strong style="font-size:15px; color:#fff;">📣 홈페이지 접속 안내 팝업 설정</strong>',
        '<label style="display:flex; align-items:center; gap:6px; font-size:12.5px; color:#fdba74;"><input type="checkbox" id="admPopEnabled" checked style="width:15px; height:15px;" /> 팝업 켜기(ON)</label>',
      '</div>',
      '<div class="form-group"><input type="text" id="admPopTitle" placeholder="팝업 제목 입력" /></div>',
      '<div class="form-group"><textarea id="admPopBody" rows="4" placeholder="손님 접속 시 띄울 안내 문구를 입력하세요."></textarea></div>',
      '<div class="btn-group" style="justify-content:flex-end;">',
        '<button type="button" class="btn btn-dark btn-sm" onclick="previewIgnisPopup()">👁 미리보기</button>',
        '<button type="button" class="btn btn-orange btn-sm" onclick="saveIgnisPopup()">💾 팝업 저장 및 배포</button>',
      '</div>'
    ].join('');
    adminSec.appendChild(box);
    if (window._ignisPopupCfg) fillPopupEditor(window._ignisPopupCfg);
  }

  function fillPopupEditor(cfg) {
    const en = document.getElementById('admPopEnabled');
    const ti = document.getElementById('admPopTitle');
    const bo = document.getElementById('admPopBody');
    if (en) en.checked = Boolean(cfg.enabled);
    if (ti && !ti.value) ti.value = cfg.title || '';
    if (bo && !bo.value) bo.value = cfg.body || '';
  }

  window.previewIgnisPopup = function () {
    const title = document.getElementById('admPopTitle')?.value.trim() || DEFAULT_POPUP.title;
    const body = document.getElementById('admPopBody')?.value.trim() || DEFAULT_POPUP.body;
    renderWelcomePopupModal({ enabled: true, version: 'preview', title, body });
  };

  window.saveIgnisPopup = async function () {
    const enabled = Boolean(document.getElementById('admPopEnabled')?.checked);
    const title = document.getElementById('admPopTitle')?.value.trim() || '';
    const body = document.getElementById('admPopBody')?.value.trim() || '';
    const nextCfg = { enabled, version: 'v-' + Date.now(), title, body };
    const { error } = await db.rpc('save_store_setting_secure', {
      p_admin_code: state.adminToken || state.staffToken, p_key: 'welcome_popup_config', p_value: JSON.stringify(nextCfg)
    });
    if (error) { alert('저장 실패: ' + error.message); return; }
    window._ignisPopupCfg = nextCfg;
    alert('✅ 접속 안내 팝업이 저장되어 모든 방문자에게 즉시 적용됩니다!');
  };

  const prevRender = window.renderAll;
  window.renderAll = function () {
    prevRender.apply(this, arguments);
    injectAdminPopupEditor();
  };
  setTimeout(initAndShowPopup, 300);
})();
// =========================================================
// [추가 기능 - 파트 3/3] 도매 단가 협상 & 실시간 역제안 마진 시뮬레이터
// =========================================================
(function initIgnisWholesaleSimulator() {
  function injectWholesaleSimulatorBox() {
    const adminSec = document.getElementById('adminPanelSection');
    if (!adminSec || document.getElementById('ignisWholesaleSimBox')) return;

    const box = document.createElement('div');
    box.id = 'ignisWholesaleSimBox';
    box.style.cssText = 'border-top:1px solid #272c3a; padding-top:16px; margin-top:16px;';
    box.innerHTML = [
      '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">',
        '<div>',
          '<strong style="font-size:15px; color:#fff;">🤝 도매 단가 협상 · 실시간 역제안 마진 시뮬레이터</strong>',
          '<div class="card-sub">벌목장·환경미화 납품자나 거래처가 제시한 단가(또는 역제안 단가) 입력 시 남는 마진율과 순수익을 즉시 계산합니다.</div>',
        '</div>',
      '</div>',
      '<div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:8px; background:#10131a; padding:12px; border-radius:8px; margin-bottom:10px;">',
        '<div><label style="font-size:11px; color:#9ca3af;">협상 품목 선택</label><select id="wsSimItemSelect" onchange="calcWholesaleSim()"></select></div>',
        '<div><label style="font-size:11px; color:#9ca3af;">상대 제안 / 역제안 단가(원)</label><input type="number" id="wsSimPriceInput" min="1" value="1000" oninput="calcWholesaleSim()" /></div>',
        '<div><label style="font-size:11px; color:#9ca3af;">거래 수량(개)</label><input type="number" id="wsSimQtyInput" min="1" value="500" oninput="calcWholesaleSim()" /></div>',
      '</div>',
      '<div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">',
        '<button type="button" class="btn btn-dark btn-sm" onclick="setWsTargetMargin(5)">순마진 5% 역제안가</button>',
        '<button type="button" class="btn btn-dark btn-sm" onclick="setWsTargetMargin(10)">순마진 10% 역제안가</button>',
        '<button type="button" class="btn btn-dark btn-sm" onclick="setWsTargetMargin(15)">순마진 15% 역제안가</button>',
        '<button type="button" class="btn btn-orange btn-sm" onclick="copyWsCounterMessage()">📋 디스코드 역제안 멘트 복사</button>',
      '</div>',
      '<div id="wsSimOutputBox" style="background:#0d1016; border:1px solid #272c3a; border-left:4px solid #22c55e; border-radius:8px; padding:12px; font-size:13px; line-height:1.6;"></div>'
    ].join('');

    adminSec.appendChild(box);
  }

  function syncWsItemOptions() {
    const sel = document.getElementById('wsSimItemSelect');
    if (!sel || state.items.length === 0) return;
    const prev = sel.value;
    sel.innerHTML = state.items.map(it =>
      '<option value="' + it.id + '">[' + esc(it.hall) + '] ' + esc(it.name) + ' (판매가 ' + Number(it.sell_price).toLocaleString() + '원)</option>'
    ).join('');
    if (prev) sel.value = prev;
    calcWholesaleSim();
  }

  window.setWsTargetMargin = function (pct) {
    const sel = document.getElementById('wsSimItemSelect');
    const it = state.items.find(x => Number(x.id) === Number(sel?.value));
    if (!it) return;
    const fee = Math.max(0, parseFloat(document.getElementById('admFeeRateInput')?.value) || 0);
    const sell = Number(it.sell_price) || 0;
    const rec = Math.max(100, Math.floor((sell * (1 - (pct + fee) / 100)) / 100) * 100);
    document.getElementById('wsSimPriceInput').value = rec;
    calcWholesaleSim();
  };

  window.calcWholesaleSim = function () {
    const sel = document.getElementById('wsSimItemSelect');
    const out = document.getElementById('wsSimOutputBox');
    const it = state.items.find(x => Number(x.id) === Number(sel?.value));
    if (!it || !out) return;

    const offer = Math.max(1, parseInt(document.getElementById('wsSimPriceInput')?.value, 10) || 0);
    const qty = Math.max(1, parseInt(document.getElementById('wsSimQtyInput')?.value, 10) || 1);
    const feeRate = Math.max(0, parseFloat(document.getElementById('admFeeRateInput')?.value) || 0);
    const sell = Number(it.sell_price) || 0;

    const feeUnit = Math.floor(sell * (feeRate / 100));
    const netUnit = sell - offer - feeUnit;
    const netPct = sell > 0 ? ((netUnit / sell) * 100).toFixed(1) : '0.0';
    const netTotal = netUnit * qty;
    const payTotal = offer * qty;
    const color = netUnit < 0 ? '#ef4444' : (Number(netPct) >= 10 ? '#22c55e' : '#fbbf24');

    out.style.borderLeftColor = color;
    out.innerHTML = [
      '<div>• <strong>' + esc(it.name) + '</strong> 매장 구매가(살 때): <strong>' + sell.toLocaleString() + '원</strong> · 공금(' + feeRate + '%): <strong>-' + feeUnit.toLocaleString() + '원/개</strong></div>',
      '<div>• 납품 지급 총액 (' + qty.toLocaleString() + '개): <strong style="color:#fff;">' + payTotal.toLocaleString() + '원</strong></div>',
      '<div style="font-size:14px; margin-top:4px;">• 이그니스 상사 실질 순마진: <strong style="color:' + color + ';">' + netPct + '% (' + (netTotal >= 0 ? '+' : '') + netTotal.toLocaleString() + '원 순수익)</strong></div>'
    ].join('');
  };

  window.copyWsCounterMessage = function () {
    const sel = document.getElementById('wsSimItemSelect');
    const it = state.items.find(x => Number(x.id) === Number(sel?.value));
    const offer = parseInt(document.getElementById('wsSimPriceInput')?.value, 10) || 0;
    const qty = parseInt(document.getElementById('wsSimQtyInput')?.value, 10) || 1;
    if (!it) return;
    const msg = '[이그니스 상사 도매 단가 역제안] 품목: ' + it.name + ' / 수량: ' + qty.toLocaleString() + '개 / 제안 단가: 개당 ' + offer.toLocaleString() + '원 (총 ' + (offer * qty).toLocaleString() + '원) 으로 거래 가능하실까요?';
    navigator.clipboard.writeText(msg).then(() => alert('디스코드/인게임 전달용 역제안 멘트가 복사되었습니다!'));
  };

  const prevRender = window.renderAll;
  window.renderAll = function () {
    prevRender.apply(this, arguments);
    injectWholesaleSimulatorBox();
    syncWsItemOptions();
  };
})();
// =========================================================
// [UI 개편] 대표 제어 패널 4단 탭 분리 & 법인 직급(부사장 포함) 확장
// =========================================================
(function initAdminPanelTabLayout() {
  let activeAdminTab = 'ITEMS'; // ITEMS | WHOLESALE | POPUP | STAFF

  window.switchIgnisAdminTab = function (tabName) {
    activeAdminTab = tabName;
    applyAdminTabVisibility();
  };

  function applyAdminTabVisibility() {
    const adminSec = document.getElementById('adminPanelSection');
    if (!adminSec || adminSec.classList.contains('hidden')) return;

    // 1. 탭 바가 없으면 패널 상단 헤더 바로 아래에 자동 생성
    let tabBar = document.getElementById('ignisAdminTabBar');
    if (!tabBar) {
      const header = adminSec.querySelector('.card-header');
      tabBar = document.createElement('div');
      tabBar.id = 'ignisAdminTabBar';
      tabBar.style.cssText = 'display:flex; gap:6px; flex-wrap:wrap; border-bottom:1px solid #272c3a; padding-bottom:12px; margin-bottom:14px;';
      header.parentNode.insertBefore(tabBar, header.nextSibling);
    }

    const isCorp = state.opMode === 'CORP';
    const tabs = [
      { id: 'ITEMS', label: '📊 시세 · 재고 관리' },
      { id: 'WHOLESALE', label: '🤝 도매 협상 · 역제안' },
      { id: 'POPUP', label: '📣 접속 팝업 · 공지' }
    ];
    if (isCorp) {
      tabs.push({ id: 'STAFF', label: '👥 임직원 인사 (사장·부사장·직원)' });
    } else if (activeAdminTab === 'STAFF') {
      activeAdminTab = 'ITEMS';
    }

    tabBar.innerHTML = tabs.map(t => {
      const isAct = activeAdminTab === t.id;
      return '<button type="button" class="btn ' + (isAct ? 'btn-orange' : 'btn-dark') + ' btn-sm" onclick="switchIgnisAdminTab(\'' + t.id + '\')">' + t.label + '</button>';
    }).join('');

    // 2. 법인 모드 직급 선택창에 '부사장' 추가
    const roleSel = document.getElementById('newStaffRole');
    if (roleSel && !roleSel.querySelector('option[value="부사장"]')) {
      roleSel.innerHTML = [
        '<option value="부사장">부사장 (총괄 권한)</option>',
        '<option value="지배인">지배인 (현장 총괄)</option>',
        '<option value="정직원" selected>정직원</option>',
        '<option value="수습사원">수습사원</option>'
      ].join('');
    }

    // 3. 선택된 탭에 해당하는 구역만 표시 (스크롤 없이 한눈에 관리)
    const marginBar = document.getElementById('admFeeRateInput')?.parentElement;
    const itemTableWrap = document.getElementById('adminItemTableBody')?.closest('.table-wrap');
    const wsBox = document.getElementById('ignisWholesaleSimBox');
    const popBox = document.getElementById('ignisAdminPopupBox');
    const staffBox = document.getElementById('adminStaffManageBox');

    if (marginBar) marginBar.classList.toggle('hidden', activeAdminTab !== 'ITEMS');
    if (itemTableWrap) itemTableWrap.classList.toggle('hidden', activeAdminTab !== 'ITEMS');
    if (wsBox) {
      wsBox.style.borderTop = 'none';
      wsBox.style.marginTop = '0';
      wsBox.style.paddingTop = '0';
      wsBox.classList.toggle('hidden', activeAdminTab !== 'WHOLESALE');
    }
    if (popBox) {
      popBox.style.borderTop = 'none';
      popBox.style.marginTop = '0';
      popBox.style.paddingTop = '0';
      popBox.classList.toggle('hidden', activeAdminTab !== 'POPUP');
    }
    if (staffBox) {
      staffBox.style.borderTop = 'none';
      staffBox.style.paddingTop = '0';
      staffBox.classList.toggle('hidden', !isCorp || activeAdminTab !== 'STAFF');
    }
  }

  const prevRender = window.renderAll;
  window.renderAll = function () {
    prevRender.apply(this, arguments);
    applyAdminTabVisibility();
  };
})();
// =========================================================
// [버그 수정] 시세·재고 수동 [저장] 즉시 반영 & 직원 로그인 연동
// =========================================================
window.saveAdminItem = async function (id) {
  const buy = parseInt(document.getElementById('admBuy_' + id)?.value, 10);
  const sell = parseInt(document.getElementById('admSell_' + id)?.value, 10);
  const stock = parseInt(document.getElementById('admStock_' + id)?.value, 10);
  if (Number.isNaN(buy) || Number.isNaN(sell) || Number.isNaN(stock)) {
    alert('숫자를 정확히 입력해 주세요.');
    return;
  }
  const { error } = await db.rpc('admin_manage_item_secure', {
    p_admin_code: state.adminToken || state.staffToken,
    p_action: 'UPDATE',
    p_item_id: Number(id),
    p_buy_price: buy,
    p_sell_price: sell,
    p_stock: stock
  });
  if (error) {
    alert('저장 실패: ' + error.message);
    return;
  }
  delete state.recPrices[id];
  await refreshAllData();
  alert('✅ 시세 및 재고 수량이 저장되었습니다!');
};
// =========================================================
// [버그 수정] 직원 로그인(verify_staff_login) 단일 JSONB 호출로 교체
// =========================================================
document.getElementById('btnStaffLogin')?.addEventListener('click', async function (e) {
  e.stopImmediatePropagation();
  const code = prompt('발급받은 직원 보안 코드(IGN-...)를 입력하세요:');
  if (!code) return;
  const { data, error } = await db.rpc('verify_staff_login', {
    p_payload: { code: code.trim(), device_token: getDeviceToken() }
  });
  if (error || !data?.success) {
    alert(data?.reason || error?.message || '인증 실패');
    return;
  }
  state.staffToken = code.trim();
  state.currentStaff = data;
  sessionStorage.setItem('ignis_staff_token', state.staffToken);
  sessionStorage.setItem('ignis_current_staff', JSON.stringify(data));
  await refreshAllData();
}, true);
// =========================================================
// [마무리 연결] 좌측 실시간 근무자 위젯 & 직원 단말기 재고·정산·인계
// =========================================================
(function initSidebarAndStaffTerminal() {
  async function updateSidebarWorkingStaff() {
    const box = document.getElementById('workingStaffList');
    const hrs = document.getElementById('sidebarHoursText');
    if (hrs && state.businessHours) hrs.textContent = state.businessHours;
    if (!box) return;

    const { data } = await db.rpc('get_working_staff_public');
    const list = Array.isArray(data) ? data : [];
    box.innerHTML = list.length === 0
      ? '<div style="font-size:12.5px; color:#9ca3af; padding:8px 0;">🔴 현재 근무중인 담당자가 없습니다.<br>(예약 남겨주시면 출근 후 연락드립니다)</div>'
      : list.map(m => '<div style="background:#10131a; border:1px solid #272c3a; border-radius:8px; padding:8px 10px; margin-bottom:6px; font-size:12.5px;"><strong>🟢 ' + esc(m.name) + '</strong> <span class="badge badge-orange">' + esc(m.role) + '</span><div style="color:#9ca3af; margin-top:3px;">연락처: ' + esc(m.contact || '미등록') + '</div></div>').join('');
  }

  function updateStaffTerminalBody() {
    const box = document.getElementById('myStaffStocksBox');
    const title = document.getElementById('staffPanelTitle');
    if (!box || !state.currentStaff) return;

    const myName = state.currentStaff.name;
    const me = state.adminManagers.find(m => Number(m.id) === Number(state.currentStaff.id));
    if (title) {
      title.innerHTML = '🪪 ' + esc(myName) + ' (' + esc(state.currentStaff.role) + ') 근무 단말기 ' + (me?.is_working ? '<span class="badge badge-green">🟢 근무중</span>' : '<span class="badge badge-red">🔴 부재중</span>');
    }

    const myStocks = state.staffStocks.filter(s => s.staff_name === myName && Number(s.qty) > 0);
    const myDone = state.orders.filter(o => o.status === '거래완료' && String(o.handler_name || '').startsWith(myName));
    const salesSum = myDone.filter(o => o.type === '구매 신청').reduce((a, b) => a + Number(b.total_price || 0), 0);
    const buySum = myDone.filter(o => o.type === '판매 신청').reduce((a, b) => a + Number(b.total_price || 0), 0);

    const stockBadges = myStocks.length === 0
      ? '<span style="color:#9ca3af;">현재 개인 보유 분산 재고가 없습니다.</span>'
      : myStocks.map(s => '<span class="badge badge-orange" style="margin-right:4px;">' + esc(s.item_name) + ' ' + Number(s.qty).toLocaleString() + '개</span>').join('');

    box.innerHTML = [
      '<div style="background:#10131a; padding:10px 12px; border-radius:8px; margin-bottom:8px;">',
        '<div style="margin-bottom:6px;"><strong>📦 내 보유 재고:</strong> ' + stockBadges + '</div>',
        '<div><strong>💰 처리 실적:</strong> 완료 ' + myDone.length + '건 · 손님 판매 수령액 <strong style="color:#4ade80;">' + salesSum.toLocaleString() + '원</strong> · 손님 매입 지급액 <strong style="color:#60a5fa;">' + buySum.toLocaleString() + '원</strong></div>',
      '</div>'
    ].join('');
  }

  window.openTransferStockModal = function () {
    if (!state.currentStaff) return;
    const myName = state.currentStaff.name;
    const myStocks = state.staffStocks.filter(s => s.staff_name === myName && Number(s.qty) > 0);
    const others = state.adminManagers.filter(m => m.name !== myName);

    if (myStocks.length === 0) {
      alert('인계할 개인 보유 재고가 없습니다.');
      return;
    }
    if (others.length === 0) {
      alert('인계받을 다른 등록 직원이 없습니다.');
      return;
    }

    openModal([
      '<h3>🔄 동료에게 전산 재고 인계</h3>',
      '<div class="form-group"><label>인계할 품목</label><select id="trItemSel">' + myStocks.map(s => '<option value="' + s.item_id + '" data-name="' + esc(s.item_name) + '">' + esc(s.item_name) + ' (보유 ' + s.qty + '개)</option>').join('') + '</select></div>',
      '<div class="form-group"><label>인계받을 동료</label><select id="trToStaffSel">' + others.map(m => '<option value="' + esc(m.name) + '">' + esc(m.name) + ' (' + esc(m.role) + ')</option>').join('') + '</select></div>',
      '<div class="form-group"><label>인계 수량 (개)</label><input type="number" id="trQtyInput" min="1" value="1" /></div>',
      '<div class="form-group"><label>특이사항 메모 (선택)</label><input type="text" id="trMemoInput" placeholder="예: 퇴근 전 교대 인계" /></div>',
      '<div class="btn-group" style="justify-content:flex-end;"><button class="btn btn-dark" onclick="closeModal()">취소</button><button class="btn btn-orange" onclick="submitTransferStock()">인계 확정</button></div>'
    ].join(''));
  };

  window.submitTransferStock = async function () {
    const sel = document.getElementById('trItemSel');
    const itemId = Number(sel?.value);
    const itemName = sel?.options[sel.selectedIndex]?.dataset.name || '';
    const toStaff = document.getElementById('trToStaffSel')?.value || '';
    const qty = Math.max(1, parseInt(document.getElementById('trQtyInput')?.value, 10) || 1);
    const memo = document.getElementById('trMemoInput')?.value.trim() || '';

    const { error } = await db.rpc('transfer_staff_stock_secure', {
      p_staff_code: state.staffToken, p_from_staff: state.currentStaff.name, p_to_staff: toStaff,
      p_item_id: itemId, p_item_name: itemName, p_qty: qty, p_memo: memo
    });
    if (error) { alert('인계 실패: ' + error.message); return; }
    closeModal();
    await refreshAllData();
    alert('✅ 재고 인계가 완료되었으며 디스코드에 자동 보고되었습니다.');
  };

  const prevRender = window.renderAll;
  window.renderAll = function () {
    prevRender.apply(this, arguments);
    updateSidebarWorkingStaff();
    updateStaffTerminalBody();
  };
})();
// =========================================================
// [동기화] 직원 단말기 상단 출근/부재중 뱃지 좌측 위젯과 100% 일치
// =========================================================
(function syncStaffBadgeWithSidebar() {
  const origRender = window.renderAll;
  window.renderAll = async function () {
    origRender.apply(this, arguments);
    if (!state.currentStaff) return;
    const { data } = await db.rpc('get_working_staff_public');
    const isWorkingNow = Array.isArray(data) && data.some(m => m.name === state.currentStaff.name && m.is_working);
    const title = document.getElementById('staffPanelTitle');
    if (title) {
      title.innerHTML = '🪪 ' + esc(state.currentStaff.name) + ' (' + esc(state.currentStaff.role) + ') 근무 단말기 ' +
        (isWorkingNow ? '<span class="badge badge-green">🟢 근무중</span>' : '<span class="badge badge-red">🔴 부재중</span>');
    }
  };
})();
// =========================================================
// [신규 기능] 직원 개인 보유 재고 직접 입고(+) 및 재량 판매·출고(-)
// =========================================================
(function initStaffOwnStockAdjuster() {
  function injectStaffAdjustButtons() {
    const transferBtn = document.getElementById('btnOpenTransferModal');
    if (!transferBtn || document.getElementById('btnStaffStockIn')) return;

    const inBtn = document.createElement('button');
    inBtn.type = 'button';
    inBtn.id = 'btnStaffStockIn';
    inBtn.className = 'btn btn-blue btn-sm';
    inBtn.textContent = '📥 내 재고 입고 (+)';
    inBtn.onclick = () => openStaffOwnStockModal('IN');

    const outBtn = document.createElement('button');
    outBtn.type = 'button';
    outBtn.id = 'btnStaffStockOut';
    outBtn.className = 'btn btn-red btn-sm';
    outBtn.textContent = '📤 재량 판매·출고 (-)';
    outBtn.onclick = () => openStaffOwnStockModal('OUT');

    transferBtn.parentNode.insertBefore(inBtn, transferBtn);
    transferBtn.parentNode.insertBefore(outBtn, transferBtn);
  }

  window.openStaffOwnStockModal = function (mode) {
    if (!state.currentStaff) return;
    const isIn = mode === 'IN';
    const myName = state.currentStaff.name;

    let optionsHtml = '';
    if (isIn) {
      optionsHtml = state.items.map(it =>
        '<option value="' + it.id + '" data-stack="' + (it.stack_size || 100) + '">[' + esc(it.hall) + '] ' + esc(it.name) + ' (전체 재고 ' + it.stock + '개)</option>'
      ).join('');
    } else {
      const myStocks = state.staffStocks.filter(s => s.staff_name === myName && Number(s.qty) > 0);
      if (myStocks.length === 0) {
        alert('현재 출고할 수 있는 개인 보유 재고가 없습니다.');
        return;
      }
      optionsHtml = myStocks.map(s => {
        const it = state.items.find(x => Number(x.id) === Number(s.item_id));
        return '<option value="' + s.item_id + '" data-stack="' + (it?.stack_size || 100) + '">' + esc(s.item_name) + ' (내 보유 ' + s.qty + '개)</option>';
      }).join('');
    }

    openModal([
      '<h3>' + (isIn ? '📥 내 보유 재고 입고 등록 (+)' : '📤 재량 판매 · 출고 처리 (-)') + '</h3>',
      '<p class="card-sub" style="margin-bottom:12px;">' + (isIn ? '채굴·매입 등으로 본인이 확보한 물량을 개인 재고 및 매장 총재고에 반영합니다.' : '본인이 보관 중인 물량을 재량껏 손님에게 직판매하거나 사용하여 차감합니다.') + '</p>',
      '<div class="form-group"><label>품목 선택</label><select id="stAdjItemSel">' + optionsHtml + '</select></div>',
      '<div class="form-group"><label>수량 (개)</label><input type="number" id="stAdjQtyInput" min="1" value="100" /></div>',
      '<div class="btn-group" style="margin-bottom:12px;">',
        '<button type="button" class="btn btn-dark btn-sm" onclick="document.getElementById(\'stAdjQtyInput\').value=Number(document.getElementById(\'stAdjItemSel\').selectedOptions[0]?.dataset.stack||100)">1세트</button>',
        '<button type="button" class="btn btn-orange btn-sm" onclick="document.getElementById(\'stAdjQtyInput\').value=Number(document.getElementById(\'stAdjQtyInput\').value)+Number(document.getElementById(\'stAdjItemSel\').selectedOptions[0]?.dataset.stack||100)*5">+5세트</button>',
      '</div>',
      '<div class="form-group"><label>' + (isIn ? '입고 사유 (예: 광산 직영 채굴, 현장 직매입)' : '출고/판매 사유 (예: 인게임 직판매 48만원, 제작 사용)') + '</label><input type="text" id="stAdjReasonInput" placeholder="사유 및 금액 메모 입력" /></div>',
      '<div class="btn-group" style="justify-content:flex-end;">',
        '<button type="button" class="btn btn-dark" onclick="closeModal()">취소</button>',
        '<button type="button" class="btn ' + (isIn ? 'btn-blue' : 'btn-red') + '" onclick="submitStaffOwnStockAdjust(\'' + mode + '\')">' + (isIn ? '입고 확정' : '출고 확정') + '</button>',
      '</div>'
    ].join(''));
  };

  window.submitStaffOwnStockAdjust = async function (mode) {
    const itemId = Number(document.getElementById('stAdjItemSel')?.value);
    const rawQty = Math.max(1, parseInt(document.getElementById('stAdjQtyInput')?.value, 10) || 0);
    const reason = document.getElementById('stAdjReasonInput')?.value.trim() || '';
    const delta = mode === 'IN' ? rawQty : -rawQty;

    const { error } = await db.rpc('staff_adjust_own_stock_secure', {
      p_staff_code: state.staffToken,
      p_item_id: itemId,
      p_delta: delta,
      p_reason: reason
    });
    if (error) {
      alert('처리 실패: ' + error.message);
      return;
    }
    closeModal();
    await refreshAllData();
    alert(mode === 'IN' ? '✅ 개인 재고 및 매장 전체 재고에 입고 반영되었습니다.' : '✅ 재량 판매/출고 처리가 완료되었습니다.');
  };

  const prevRender = window.renderAll;
  window.renderAll = function () {
    prevRender.apply(this, arguments);
    injectStaffAdjustButtons();
  };
})();
// =========================================================
// [기능 보강] 거래현황에서 '거래완료' 건 개별 삭제 & 완료 내역 일괄 정리
// =========================================================
(function enableDeleteCompletedOrders() {
  window.deleteCompletedOrder = async function (code) {
    if (!confirm('[' + code + '] 거래완료 내역을 삭제하시겠습니까?\n(이미 반영된 창고 재고 수량은 그대로 유지됩니다)')) return;
    await handleOrderAction(code, 'DELETE_SINGLE');
  };

  window.clearAllCompletedOrders = async function () {
    if (!confirm('모든 거래완료 내역을 일괄 삭제하시겠습니까?')) return;
    await handleOrderAction('', 'CLEAR_COMPLETED');
  };

  const prevRenderOrders = window.renderOrdersTable;
  window.renderOrdersTable = function () {
    prevRenderOrders.apply(this, arguments);
    const tbody = document.getElementById('ordersTableBody');
    const isStaff = Boolean(state.adminToken || state.currentStaff);
    if (!tbody || !isStaff) return;

    // 거래완료 행의 마지막 칸('-')을 [삭제] 버튼으로 교체
    const rows = tbody.querySelectorAll('tr');
    state.orders.forEach((o, idx) => {
      if (o.status === '거래완료' && rows[idx]) {
        const lastTd = rows[idx].lastElementChild;
        if (lastTd) {
          lastTd.innerHTML = '<button type="button" class="btn btn-red btn-sm" onclick="deleteCompletedOrder(\'' + esc(o.order_code) + '\')">삭제</button>';
        }
      }
    });
  };
})();
