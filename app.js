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
