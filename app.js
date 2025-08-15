
// WoodCrafting Facturation - PWA (local-first). No external libs.
const state = {
  org: { name: "WoodCrafting", slogan: "Facturation claire et rapide", tva: 0.19, currency: "TND", address:"", phone:"", email:"" },
  clients: [],
  items: [],
  invoices: [],
  payments: [],
  counters: { invoice: 1, quote: 1 }
};

const storageKey = "woodcrafting_facturation_v1";
function save() { localStorage.setItem(storageKey, JSON.stringify(state)); }
function load() {
  const raw = localStorage.getItem(storageKey);
  if (raw) {
    try { const data = JSON.parse(raw);
      Object.assign(state, data);
    } catch(e) { console.warn("Reset storage due to parse error"); }
  }
}
load();

// Helpers
const $ = sel => document.querySelector(sel);
function formatMoney(x){ return new Intl.NumberFormat('fr-TN', {style:'currency', currency: state.org.currency}).format(x||0); }
function today(){ return new Date().toISOString().slice(0,10); }
function nextInvoiceNumber() {
  const y = new Date().getFullYear();
  const seq = String(state.counters.invoice).padStart(4,'0');
  return `FAC-${y}-${seq}`;
}
function pushPayment(invId, amount, date, mode) {
  state.payments.push({ id: crypto.randomUUID(), invoiceId: invId, amount: Number(amount)||0, date, mode });
}
function invoiceTotals(inv) {
  const sub = inv.lines.reduce((s,l)=> s + (Number(l.qty)||0) * (Number(l.price)||0), 0);
  const remise = Number(inv.remise)||0;
  const afterRemise = Math.max(0, sub - remise);
  const tva = inv.tvaIncluded ? 0 : afterRemise * Number(state.org.tva);
  const total = afterRemise + tva;
  const paid = state.payments.filter(p=>p.invoiceId===inv.id).reduce((s,p)=>s+p.amount,0);
  const due = Math.max(0, total - paid);
  return { sub, remise, tva, total, paid, due };
}

// Simple router
const screens = ["dashboard","clients","items","invoices","payments","reports","settings"];
function show(screen){
  screens.forEach(s=> $(`#screen-${s}`).style.display = (s===screen ? "block" : "none"));
  document.querySelectorAll(".nav button").forEach(b=> b.classList.toggle("active", b.dataset.goto===screen));
  if (screen==="dashboard") renderDashboard();
  if (screen==="clients") renderClients();
  if (screen==="items") renderItems();
  if (screen==="invoices") renderInvoices();
  if (screen==="payments") renderPayments();
  if (screen==="reports") renderReports();
  if (screen==="settings") renderSettings();
  history.replaceState({}, "", `#${screen}`);
}
window.addEventListener("hashchange", ()=>{
  const target = location.hash.replace("#","");
  if (screens.includes(target)) show(target);
});

// --- Charts (no external libraries) ---
function monthlyTotals() {
  // returns array of 12 numbers for current year
  const y = new Date().getFullYear();
  const arr = Array(12).fill(0);
  state.invoices.forEach(inv=>{
    const d = new Date(inv.date || Date.now());
    if (d.getFullYear() === y) {
      const m = d.getMonth();
      arr[m] += invoiceTotals(inv).total;
    }
  });
  return arr;
}

function drawBarChart(canvasId, data) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  // clear
  ctx.clearRect(0,0,W,H);
  // padding
  const padL = 60, padR = 10, padT = 10, padB = 30;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  // axis
  ctx.strokeStyle = '#444';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padL, padT);
  ctx.lineTo(padL, padT + chartH);
  ctx.lineTo(padL + chartW, padT + chartH);
  ctx.stroke();
  // bars
  const maxVal = Math.max(1, ...data);
  const barW = chartW / (data.length * 1.3);
  const gap = barW * 0.3;
  ctx.font = '12px sans-serif';
  data.forEach((v, i)=>{
    const x = padL + i * (barW + gap) + gap;
    const h = chartH * (v / maxVal);
    const y = padT + chartH - h;
    ctx.fillStyle = '#1F1A17';
    ctx.fillRect(x, y, barW, h);
    // month label
    const months = ['J','F','M','A','M','J','J','A','S','O','N','D'];
    ctx.fillStyle = '#333';
    ctx.textAlign = 'center';
    ctx.fillText(months[i], x + barW/2, padT + chartH + 14);
  });
  // Y-scale labels (0, 50%, 100%)
  ctx.textAlign = 'right';
  ctx.fillStyle = '#333';
  const label0 = 0;
  const label50 = maxVal/2;
  const label100 = maxVal;
  const fmt = new Intl.NumberFormat('fr-TN', { style:'currency', currency: state.org.currency });
  ctx.fillText(fmt.format(label0), padL-6, padT + chartH);
  ctx.fillText(fmt.format(label50), padL-6, padT + chartH/2);
  ctx.fillText(fmt.format(label100), padL-6, padT + 10);
}

function refreshCharts(){
  drawBarChart('salesChart', monthlyTotals());
}

// Render functions
function renderDashboard(){
  const ca = state.invoices.reduce((s,inv)=> s + invoiceTotals(inv).total, 0);
  const impayees = state.invoices.filter(inv=> invoiceTotals(inv).due>0).length;
  $("#dash-ca").textContent = formatMoney(ca);
  $("#dash-imp").textContent = impayees;
  // last invoices
  const tbody = $("#dash-last");
  tbody.innerHTML = "";
  [...state.invoices].slice(-5).reverse().forEach(inv=>{
    const {total, due} = invoiceTotals(inv);
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${inv.number}</td><td>${inv.clientName||""}</td><td>${formatMoney(total)}</td>
    <td><span class="badge ${due>0?'status-unpaid':'status-paid'}">${due>0?'Impayée':'Payée'}</span></td>`;
    tbody.appendChild(tr);
  });
  refreshCharts();
}
function renderClients(){
  const list = $("#clients-list");
  list.innerHTML = "";
  state.clients.forEach(c=>{
    const li = document.createElement("div");
    li.className="card";
    li.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;">
      <div><strong>${c.name}</strong><div class="small">${c.fiscal || ""}</div><div class="small">${c.phone||""} · ${c.email||""}</div></div>
      <div class="actions">
        <button class="soft" data-edit="${c.id}">Modifier</button>
        <button class="soft" data-del="${c.id}">Supprimer</button>
      </div>
    </div>`;
    list.appendChild(li);
  });
}
function renderItems(){
  const tbody = $("#items-tbody");
  tbody.innerHTML="";
  state.items.forEach(it=>{
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${it.name}</td><td>${it.unit||"u"}</td><td>${formatMoney(it.price||0)}</td>
    <td><button class="soft" data-edit="${it.id}">Éditer</button> <button class="soft" data-del="${it.id}">Supprimer</button></td>`;
    tbody.appendChild(tr);
  });
}
function renderInvoices(){
  const tbody = $("#inv-tbody");
  tbody.innerHTML="";
  state.invoices.forEach(inv=>{
    const {total, due} = invoiceTotals(inv);
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${inv.number}</td><td>${inv.date}</td><td>${inv.clientName||""}</td><td>${formatMoney(total)}</td>
    <td>${formatMoney(due)}</td>
    <td>
      <button class="soft" data-open="${inv.id}">Ouvrir</button>
      <button class="soft" data-pay="${inv.id}">Paiement</button>
      <button class="soft" data-del="${inv.id}">Supprimer</button>
    </td>`;
    tbody.appendChild(tr);
  });
}
function renderPayments(){
  const tbody = $("#pay-tbody");
  tbody.innerHTML="";
  state.payments.slice().reverse().forEach(p=>{
    const inv = state.invoices.find(i=>i.id===p.invoiceId);
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${p.date}</td><td>${inv?inv.number:"?"}</td><td>${p.mode||""}</td><td>${formatMoney(p.amount)}</td>`;
    tbody.appendChild(tr);
  });
}
function renderReports(){
  // simple numbers
  const totalCA = state.invoices.reduce((s,i)=> s + invoiceTotals(i).total, 0);
  const totalPaid = state.invoices.reduce((s,i)=> s + invoiceTotals(i).paid, 0);
  const totalDue = totalCA - totalPaid;
  $("#rep-ca").textContent = formatMoney(totalCA);
  $("#rep-paid").textContent = formatMoney(totalPaid);
  $("#rep-due").textContent = formatMoney(totalDue);
}
function renderSettings(){
  $("#org-name").value = state.org.name||"";
  $("#org-slogan").value = state.org.slogan||"";
  $("#org-address").value = state.org.address||"";
  $("#org-phone").value = state.org.phone||"";
  $("#org-email").value = state.org.email||"";
  $("#org-tva").value = state.org.tva;
  $("#org-currency").value = state.org.currency;
}

// Actions
document.addEventListener("click", (e)=>{
  const t = e.target;
  if (t.matches("[data-goto]")) show(t.dataset.goto);
  if (t.matches("#client-add")) {
    const f = $("#client-form");
    const c = { id: crypto.randomUUID(), name: f.name.value.trim(), fiscal: f.fiscal.value.trim(), phone: f.phone.value.trim(), email: f.email.value.trim(), address: f.address.value.trim() };
    if(!c.name) return alert("Nom obligatoire");
    state.clients.push(c); save(); f.reset(); renderClients();
  }
  if (t.matches("#item-add")) {
    const f = $("#item-form");
    const it = { id: crypto.randomUUID(), name: f.name.value.trim(), unit: f.unit.value.trim()||"u", price: Number(f.price.value)||0 };
    if(!it.name) return alert("Désignation obligatoire");
    state.items.push(it); save(); f.reset(); renderItems();
  }
  if (t.matches("[data-del]")) {
    const id = t.dataset.del;
    if(confirm("Supprimer ?")) {
      // remove from respective arrays
      state.clients = state.clients.filter(c=>c.id!==id);
      state.items = state.items.filter(i=>i.id!==id);
      state.invoices = state.invoices.filter(i=>i.id!==id);
      save(); renderClients(); renderItems(); renderInvoices(); renderDashboard();
    }
  }
  if (t.matches("#inv-new")) openInvoiceEditor();
  if (t.matches("[data-open]")) openInvoiceViewer(t.dataset.open);
  if (t.matches("[data-pay]")) openPaymentDialog(t.dataset.pay);
  if (t.matches("#org-save")) {
    state.org.name = $("#org-name").value.trim();
    state.org.slogan = $("#org-slogan").value.trim();
    state.org.address = $("#org-address").value.trim();
    state.org.phone = $("#org-phone").value.trim();
    state.org.email = $("#org-email").value.trim();
    state.org.tva = Number($("#org-tva").value)||0;
    state.org.currency = $("#org-currency").value.trim()||"TND";
    save();
    alert("Paramètres enregistrés");
    renderDashboard();
  }
  if (t.matches("#export-json")) {
    const blob = new Blob([JSON.stringify(state,null,2)], {type:"application/json"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "woodcrafting-donnees.json"; a.click();
  }
  if (t.matches("#import-json")) {
    $("#import-file").click();
  }
});

$("#import-file").addEventListener("change", async (e)=>{
  const file = e.target.files[0]; if(!file) return;
  const text = await file.text();
  try {
    const data = JSON.parse(text);
    localStorage.setItem(storageKey, JSON.stringify(data));
    location.reload();
  } catch(err){
    alert("Fichier invalide");
  }
});

function openPaymentDialog(invId){
  const inv = state.invoices.find(i=>i.id===invId);
  const amountDue = invoiceTotals(inv).due;
  const amount = prompt(`Montant reçu (max ${amountDue.toFixed(3)})`, amountDue.toFixed(3));
  if(amount===null) return;
  const mode = prompt("Mode de paiement (espèces, virement, chèque)", "espèces") || "espèces";
  pushPayment(inv.id, Number(amount)||0, today(), mode); save(); renderInvoices(); renderPayments(); renderDashboard();
}

function openInvoiceEditor(existingId){
  const inv = existingId ? state.invoices.find(i=>i.id===existingId) : {
    id: crypto.randomUUID(),
    number: nextInvoiceNumber(),
    date: today(),
    clientId: "",
    clientName: "",
    lines: [],
    remise: 0,
    tvaIncluded: false,
    notes: ""
  };
  const wrapper = $("#modal");
  wrapper.innerHTML = `
    <div class="card" style="max-width:900px;margin:20px auto;">
      <div class="actions no-print" style="justify-content:space-between;align-items:center;">
        <strong>${existingId?"Éditer la facture":"Nouvelle facture"}</strong>
        <div class="actions">
          <button class="soft" id="inv-add-line">Ajouter ligne</button>
          <button class="soft" id="inv-save-close">Enregistrer</button>
          <button class="soft" id="inv-cancel">Fermer</button>
        </div>
      </div>
      <div class="grid cols-2">
        <div class="card">
          <label>Numéro</label>
          <input id="f-number" value="${inv.number}"/>
          <label>Date</label>
          <input type="date" id="f-date" value="${inv.date}"/>
          <label>Client</label>
          <select id="f-client"></select>
          <div class="small">ou saisir un nom direct :</div>
          <input id="f-clientname" value="${inv.clientName||""}" placeholder="Nom du client"/>
        </div>
        <div class="card">
          <label>Remise (TND)</label><input type="number" step="0.001" id="f-remise" value="${inv.remise}"/>
          <label><input type="checkbox" id="f-tvaIncluded" ${inv.tvaIncluded?"checked":""}/> Prix incluent la TVA</label>
          <label>Notes</label><textarea id="f-notes">${inv.notes||""}</textarea>
        </div>
      </div>
      <div class="card">
        <table id="f-lines">
          <thead><tr><th>Désignation</th><th>Qté</th><th>PU HT</th><th>Total</th><th></th></tr></thead>
          <tbody></tbody>
          <tfoot>
            <tr><td colspan="3" style="text-align:right;">Sous-total</td><td id="sum-sub">0</td><td></td></tr>
            <tr><td colspan="3" style="text-align:right;">Remise</td><td id="sum-rem">0</td><td></td></tr>
            <tr><td colspan="3" style="text-align:right;">TVA</td><td id="sum-tva">0</td><td></td></tr>
            <tr><td colspan="3" style="text-align:right;" class="total-box">Total</td><td id="sum-total" class="total-box">0</td><td></td></tr>
          </tfoot>
        </table>
      </div>
    </div>
  `;
  wrapper.style.display="block";

  // fill clients
  const sel = $("#f-client"); sel.innerHTML = `<option value="">— choisir —</option>`;
  state.clients.forEach(c=>{
    const opt = document.createElement("option");
    opt.value = c.id; opt.textContent = c.name;
    if(inv.clientId===c.id) opt.selected = true;
    sel.appendChild(opt);
  });

  function addLine(line){
    line = line || { id: crypto.randomUUID(), name:"", qty:1, price:0 };
    inv.lines.push(line);
    const tr = document.createElement("tr");
    tr.innerHTML = `<td><input data-k="name" value="${line.name}" list="items-datalist"/></td>
      <td><input type="number" step="0.001" data-k="qty" value="${line.qty}"/></td>
      <td><input type="number" step="0.001" data-k="price" value="${line.price}"/></td>
      <td class="line-total"></td>
      <td><button class="soft">Supprimer</button></td>`;
    tr.querySelector("button").onclick = ()=> { inv.lines = inv.lines.filter(l=>l!==line); tr.remove(); recalc(); };
    tr.querySelectorAll("input").forEach(inp=> inp.oninput = (ev)=>{ line[inp.dataset.k] = inp.type==="number" ? Number(inp.value) : inp.value; recalc(); });
    $("#f-lines tbody").appendChild(tr);
    recalc();
  }

  $("#inv-add-line").onclick = ()=> addLine();
  $("#f-client").onchange = ()=>{
    inv.clientId = $("#f-client").value;
    const c = state.clients.find(x=>x.id===inv.clientId);
    if(c) { inv.clientName = c.name; $("#f-clientname").value = inv.clientName; }
  };
  $("#f-clientname").oninput = ()=> inv.clientName = $("#f-clientname").value;
  $("#f-number").oninput = ()=> inv.number = $("#f-number").value;
  $("#f-date").oninput = ()=> inv.date = $("#f-date").value;
  $("#f-remise").oninput = ()=> inv.remise = Number($("#f-remise").value)||0;
  $("#f-tvaIncluded").onchange = ()=> inv.tvaIncluded = $("#f-tvaIncluded").checked;
  $("#f-notes").oninput = ()=> inv.notes = $("#f-notes").value;

  $("#inv-save-close").onclick = ()=>{
    const idx = state.invoices.findIndex(i=>i.id===inv.id);
    if(idx>=0) state.invoices[idx]=inv; else { state.invoices.push(inv); state.counters.invoice++; }
    save(); wrapper.style.display="none"; renderInvoices(); renderDashboard();
  };
  $("#inv-cancel").onclick = ()=>{ wrapper.style.display="none"; };

  // datalist for items
  const dl = document.createElement("datalist"); dl.id="items-datalist";
  state.items.forEach(it=>{
    const o = document.createElement("option"); o.value=it.name; dl.appendChild(o);
  });
  wrapper.appendChild(dl);

  // existing lines
  if(inv.lines.length===0) addLine(); else inv.lines.forEach(addLine);

  function recalc(){
    const {sub, remise, tva, total} = invoiceTotals(inv);
    // update row totals
    $("#f-lines tbody").querySelectorAll("tr").forEach((tr,i)=>{
      const l = inv.lines[i];
      tr.querySelector(".line-total").textContent = formatMoney((Number(l.qty)||0)*(Number(l.price)||0));
    });
    $("#sum-sub").textContent = formatMoney(sub);
    $("#sum-rem").textContent = "- " + formatMoney(remise);
    $("#sum-tva").textContent = formatMoney(tva);
    $("#sum-total").textContent = formatMoney(total);
  }
}

function openInvoiceViewer(id){
  const inv = state.invoices.find(i=>i.id===id);
  const org = state.org;
  const t = invoiceTotals(inv);
  const wrapper = $("#modal");
  wrapper.innerHTML = `
    <div class="invoice-paper">
      <div class="actions no-print" style="display:flex;justify-content:flex-end;gap:8px;">
        <button class="soft" id="btn-print">Imprimer</button>
        <button class="soft" id="btn-edit">Éditer</button>
      </div>
      <div class="grid cols-2">
        <div class="logo-big">
          <img src="icons/icon-192.png" width="40" height="40" alt="logo"/>
          <div>
            <div>WoodCrafting Facturation</div>
            <div class="small">${org.slogan||""}</div>
          </div>
        </div>
        <div style="text-align:right;">
          <div><strong>Facture</strong> ${inv.number}</div>
          <div>Date: ${inv.date}</div>
        </div>
      </div>
      <hr class="sep"/>
      <div class="grid cols-2">
        <div>
          <div class="small">Facturé à</div>
          <div><strong>${inv.clientName||""}</strong></div>
        </div>
        <div style="text-align:right;">
          <div>${org.address||""}</div>
          <div>${org.phone||""}</div>
          <div>${org.email||""}</div>
          <div>TVA: ${(org.tva*100).toFixed(0)}%</div>
        </div>
      </div>
      <div class="card" style="margin-top:12px;">
        <table>
          <thead><tr><th>Désignation</th><th>Qté</th><th>PU HT</th><th>Total</th></tr></thead>
          <tbody>
            ${inv.lines.map(l=>`<tr><td>${l.name}</td><td>${l.qty}</td><td>${formatMoney(l.price)}</td><td>${formatMoney((Number(l.qty)||0)*(Number(l.price)||0))}</td></tr>`).join("")}
          </tbody>
          <tfoot>
            <tr><td colspan="3" style="text-align:right;">Sous-total</td><td>${formatMoney(t.sub)}</td></tr>
            <tr><td colspan="3" style="text-align:right;">Remise</td><td>- ${formatMoney(t.remise)}</td></tr>
            <tr><td colspan="3" style="text-align:right;">TVA</td><td>${formatMoney(t.tva)}</td></tr>
            <tr><td colspan="3" style="text-align:right;"><strong>Total</strong></td><td><strong>${formatMoney(t.total)}</strong></td></tr>
            <tr><td colspan="3" style="text-align:right;">Payé</td><td>${formatMoney(t.paid)}</td></tr>
            <tr><td colspan="3" style="text-align:right;">Restant</td><td>${formatMoney(t.due)}</td></tr>
          </tfoot>
        </table>
      </div>
      <div style="margin-top:8px;" class="small">${inv.notes||""}</div>
    </div>
  `;
  wrapper.style.display="block";
  $("#btn-print").onclick = ()=> window.print();
  $("#btn-edit").onclick = ()=> openInvoiceEditor(inv.id);
}

function boot(){
  // menu
  document.querySelectorAll(".nav button").forEach(btn=> btn.addEventListener("click", ()=> show(btn.dataset.goto)));
  const target = location.hash.replace("#","");
  show(screens.includes(target)?target:"dashboard");
}
boot();
