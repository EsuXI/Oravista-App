import catalog from '../data/serviceCatalog';

const services = catalog.categories.flatMap(category => category.services);
export function appointmentPrice(appointment) {
  const name = String(appointment.service_type || appointment.service || '').trim().toLowerCase();
  const service = services.find(item => [item.name, item.mobileName].some(value => value.toLowerCase() === name));
  const raw = appointment.amount ?? appointment.base_price ?? appointment.basePrice ?? appointment.price ?? appointment.service_price;
  const amount = raw == null || raw === '' ? null : Number(raw);
  const published = ['approved', 'paid'].includes(String(appointment.billing_status || appointment.billingStatus || '').toLowerCase());
  if (service?.priceType === 'quote' && !published && (amount === null || amount === 0)) return 'Awaiting clinic quote';
  if (amount === null || !Number.isFinite(amount)) return 'Not provided';
  const formatted = `₱${amount.toLocaleString('en-PH', {minimumFractionDigits:2, maximumFractionDigits:2})}`;
  const status = String(appointment.status || '').trim().toLowerCase();
  if (!published && !['completed', 'cancelled', 'canceled', 'denied'].includes(status) && amount === service?.basePrice) {
    if (service.priceType === 'down_payment') return `${formatted} down payment`;
    if (service.priceType === 'starting') return `${formatted} starting estimate`;
  }
  return formatted;
}
