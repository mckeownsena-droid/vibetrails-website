(() => {
  const cents = value => Math.round(Number(value) * 100);
  const methods = ['Mobile Money', 'Cash', 'Bank Transfer', 'Card'];
  const status = (paid, due) => paid <= 0 ? 'unpaid' : paid >= due ? 'paid' : 'part-paid';
  async function getBooking(id) {
    const {data, error} = await sb.from('bookings').select('*').eq('id', id).single();
    if (error || !data) { alert(error?.message || 'Booking not found.'); return null; }
    return data;
  }
  async function savePayment(booking, paid, method) {
    const due = cents(booking.amount_due);
    const {data, error} = await sb.from('bookings').update({
      amount_paid: paid / 100, payment_method: method, payment_status: status(paid, due)
    }).eq('id', booking.id).eq('amount_paid', booking.amount_paid).eq('amount_due', booking.amount_due).select('id').maybeSingle();
    if (error) { alert(error.message); return false; }
    if (!data) { alert('The payment could not be updated. It may have changed elsewhere. Reopen the booking and try again.'); return false; }
    return true;
  }
  async function openPayment(id, add) {
    const booking = await getBooking(id);
    if (!booking) return;
    const paid = cents(booking.amount_paid), due = cents(booking.amount_due);
    const remaining = Math.max(0, due - paid);
    if (add && !remaining) return alert('This booking is fully paid. Use Edit payment to correct the total.');
    const method = booking.payment_method || 'Mobile Money';
    modal(`<h2>${add?'Add payment':'Edit payment'}</h2><p class="sub">${esc(booking.customer_name)}</p><div class="payment-summary"><div>Amount due <b>${money(due/100)}</b></div><div>Already paid <b>${money(paid/100)}</b></div><div>Outstanding <b>${money(remaining/100)}</b></div></div><form id="paymentForm"><div class="field"><label for="paymentAmount">${add?'Additional payment amount':'Corrected total amount paid'}</label><input id="paymentAmount" type="number" inputmode="decimal" min="${add?'0.01':'0'}" max="${(add?remaining:due)/100}" step="0.01" value="${add?'':paid/100}" placeholder="${add?'Amount received':''}" required></div><div class="field"><label for="paymentMethod">Payment method</label><select id="paymentMethod">${methods.map(m=>`<option ${m===method?'selected':''}>${m}</option>`).join('')}</select></div><div class="payment-summary" aria-live="polite"><div>New total paid <b id="newPaymentTotal">${money(paid/100)}</b></div><div>New balance <b id="newPaymentBalance">${money(remaining/100)}</b></div></div><button class="btn" id="savePaymentBtn">${add?'Record payment':'Save changes'}</button></form>`, () => {
      const amount = $('#paymentAmount'), submit = $('#savePaymentBtn');
      const total = () => (add?paid:0) + cents(amount.value);
      amount.oninput = () => {
        const next = total();
        $('#newPaymentTotal').textContent = money(next/100);
        $('#newPaymentBalance').textContent = money(Math.max(0,due-next)/100);
      };
      $('#paymentForm').onsubmit = async event => {
        event.preventDefault();
        const next = total();
        if (submit.disabled || !amount.checkValidity() || !Number.isFinite(next) || next < 0 || next > due || (add && next <= paid)) return;
        submit.disabled = true;
        try {
          if (await savePayment(booking, next, $('#paymentMethod').value)) { closeM(); await load(); }
        } catch (error) { alert(error.message || 'Unable to save payment.'); }
        finally { submit.disabled = false; }
      };
    });
  }
  window.recordPayment = id => openPayment(id, true);
  window.editPayment = id => openPayment(id, false);
  window.deletePayment = async id => {
    const booking = await getBooking(id);
    if (!booking || +booking.amount_paid <= 0) return;
    if (!confirm(`Reset the recorded payment of ${money(booking.amount_paid)} for ${booking.customer_name} to zero? This does not delete the booking.`)) return;
    if (await savePayment(booking, 0, null)) await load();
  };
})();
