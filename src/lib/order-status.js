export const orderStatusLabels = Object.freeze({
  menunggu_admin: 'Menunggu admin',
  dikonfirmasi_admin: 'Dikonfirmasi',
  berjalan: 'Berjalan',
  selesai: 'Selesai',
  ditolak_admin: 'Ditolak admin',
  dibatalkan_customer: 'Dibatalkan customer',
});

export const adminOrderStatuses = Object.freeze([
  'menunggu_admin',
  'dikonfirmasi_admin',
  'berjalan',
  'selesai',
  'ditolak_admin',
]);

export const finalOrderStatuses = Object.freeze([
  'selesai',
  'ditolak_admin',
  'dibatalkan_customer',
]);

export function validAdminOrderStatus(status) {
  return adminOrderStatuses.includes(status);
}

export function isFinalOrderStatus(status) {
  return finalOrderStatuses.includes(status);
}

export function filterOrders(orders, query = '', status = '') {
  const normalizedQuery = query.trim().toLocaleLowerCase('id-ID');
  return orders.filter((order) => {
    if (status && order.status !== status) return false;
    if (!normalizedQuery) return true;
    return [order.id, order.customer_name, order.partner_name, order.service_request]
      .some((value) => String(value || '').toLocaleLowerCase('id-ID').includes(normalizedQuery));
  });
}
