(() => {
  const cents = value => Math.round(Number(value) * 100);
  const methods = ['Mobile Money', 'Cash', 'Bank Transfer', 'Card'];
  const active = history => history.filter(p => !p.deleted_at);
  const total = history => active(history).reduce((sum,p)=>sum+cents(p.amount),0);
  const label = p => p.origin==='opening'?'Opening balance':p.recorded_at?new Date(p.recorded_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Accra'}):'Payment';
  const dialog = (html, callback) => { if ($('#dlg').open) closeM(); modal(html, callback); };
  function summary(booking) {
    return `<div class="payment-summary"><div>Amount due <b>${money(booking.amount_due)}</b></div><div>Already paid <b>${money(booking.amount_paid)}</b></div><div>Outstanding <b>${money(Math.max(0,+booking.amount_due-+booking.amount_paid))}</b></div></div>`;
  }
  async function getBooking(id) {
    const {data,error}=await sb.from('bookings').select('*').eq('id',id).single();
    if(error||!data){alert(error?.message||'Booking not found.');return null;}
    if(!Array.isArray(data.payment_history)||data.payment_revision==null){alert('Payment History is unavailable. Refresh the page and try again.');return null;}
    return data;
  }
  async function saveHistory(booking,history) {
    const {data,error}=await sb.from('bookings').update({payment_history:history}).eq('id',booking.id).eq('payment_revision',booking.payment_revision).select('id').maybeSingle();
    if(error){alert(error.message);return false;}
    if(!data){alert('Payment history changed or could not be saved. Reopen the booking and try again.');return false;}
    return true;
  }
  async function showHistory(id, deleting=false) {
    const booking=await getBooking(id);if(!booking)return;
    const entries=active(booking.payment_history), deleted=booking.payment_history.length-entries.length;
    dialog(`<h2>${deleting?'Delete payment':'Payment history'}</h2><p class="sub">${esc(booking.customer_name)}</p>${summary(booking)}${entries.length?entries.map((p,i)=>`<div class="card" style="margin:8px 0;padding:12px"><b>${money(p.amount)}</b><p class="sub" style="margin:5px 0 10px">${esc(label(p))} · ${esc(p.method||'Method not recorded')}</p><div class="payment-actions"><button type="button" class="btn alt small" data-payment-edit="${i}">Edit</button><button type="button" class="btn small danger" data-payment-delete="${i}">Delete</button></div></div>`).join(''):'<p class="muted">No recorded payments.</p>'}${deleted?`<p class="muted">${deleted} deleted payment${deleted===1?'':'s'} retained for record-keeping and excluded from the total.</p>`:''}${+booking.amount_paid<+booking.amount_due?'<button type="button" class="btn" id="historyAdd">Add payment</button>':''}`,()=>{
      $$('[data-payment-edit]').forEach(btn=>btn.onclick=()=>openEntry(id,entries[+btn.dataset.paymentEdit].id));
      $$('[data-payment-delete]').forEach(btn=>btn.onclick=async()=>{
        const entry=entries[+btn.dataset.paymentDelete];
        if(!confirm(`Delete the payment of ${money(entry.amount)}? Other payments and the booking will stay unchanged.`))return;
        btn.disabled=true;
        try {
          const history=booking.payment_history.map(p=>p.id===entry.id?{...p,deleted_at:new Date().toISOString()}:p);
          if(await saveHistory(booking,history)){await load();await showHistory(id,deleting);}
        } catch(error){alert(error.message||'Unable to delete payment.');}
        finally{btn.disabled=false;}
      });
      const add=$('#historyAdd');if(add)add.onclick=()=>openEntry(id,null);
    });
  }
  async function openEntry(id, entryId) {
    const booking=await getBooking(id);if(!booking)return;
    const history=booking.payment_history, entry=entryId?active(history).find(p=>p.id===entryId):null;
    if(entryId&&!entry){alert('This payment is no longer active.');return showHistory(id);}
    const add=!entry,due=cents(booking.amount_due),paid=total(history),previous=entry?cents(entry.amount):0,other=paid-previous;
    const max=Math.max(0,due-other,entry?previous:0);
    if(add && max<=0)return alert('This booking is fully paid.');
    const method=entry?entry.method:(booking.payment_method||'Mobile Money');
    const choices=[...new Set(['',...methods,...(method&&!methods.includes(method)?[method]:[])])];
    dialog(`<h2>${add?'Add payment':'Edit payment'}</h2><p class="sub">${esc(booking.customer_name)}${entry?' · '+esc(label(entry)):''}</p>${summary(booking)}<form id="paymentForm"><div class="field"><label for="paymentAmount">${add?'Additional payment amount':'Payment amount'}</label><input id="paymentAmount" type="number" inputmode="decimal" min="0.01" max="${max/100}" step="0.01" value="${entry?previous/100:''}" placeholder="Amount received" required></div><div class="field"><label for="paymentMethod">Payment method</label><select id="paymentMethod">${choices.map(m=>`<option value="${esc(m)}" ${m===(method||'')?'selected':''}>${esc(m||'Not recorded')}</option>`).join('')}</select></div><div class="payment-summary" aria-live="polite"><div>New total paid <b id="newPaymentTotal">${money(paid/100)}</b></div><div>New balance <b id="newPaymentBalance">${money(Math.max(0,due-paid)/100)}</b></div></div><button class="btn" id="savePaymentBtn">${add?'Record payment':'Save changes'}</button></form>${entry?'<button type="button" class="btn alt" id="returnHistory" style="margin-top:8px">Back to payment history</button>':''}`,()=>{
      const amount=$('#paymentAmount'),submit=$('#savePaymentBtn');
      amount.oninput=()=>{let next=other+cents(amount.value);$('#newPaymentTotal').textContent=money(next/100);$('#newPaymentBalance').textContent=money(Math.max(0,due-next)/100);};
      if(entry)$('#returnHistory').onclick=()=>showHistory(id);
      $('#paymentForm').onsubmit=async event=>{
        event.preventDefault();
        const value=cents(amount.value);
        if(submit.disabled||!amount.checkValidity()||!Number.isFinite(value)||value<=0||value>max)return;
        submit.disabled=true;
        try{
          const paymentMethod=$('#paymentMethod').value||null;
          const next=add?[...history,{id:crypto.randomUUID(),amount:value/100,method:paymentMethod,origin:'payment',recorded_at:new Date().toISOString()}]:history.map(p=>p.id===entry.id?{...p,amount:value/100,method:paymentMethod,edited_at:new Date().toISOString()}:p);
          if(await saveHistory(booking,next)){closeM();await load();if(!add)await showHistory(id);}
        }catch(error){alert(error.message||'Unable to save payment.');}
        finally{submit.disabled=false;}
      };
    });
  }
  window.recordPayment=id=>openEntry(id,null);
  window.editPayment=id=>showHistory(id);
  window.deletePayment=id=>showHistory(id,true);
})();
