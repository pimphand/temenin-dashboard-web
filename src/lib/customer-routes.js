export function selectedPartnerId(searchParams) {
  const values = searchParams.getAll('partner');
  if (values.length !== 1 || !/^[1-9]\d*$/.test(values[0])) return null;
  const id = Number(values[0]);
  return Number.isInteger(id) && id <= 2147483647 ? values[0] : null;
}

export function customerOrdersPath(searchParams) {
  const partnerId = selectedPartnerId(searchParams);
  return `/customer/orders${partnerId ? `?partner=${partnerId}` : ''}#orders`;
}

export function customerOrdersLoginPath(searchParams) {
  const partnerId = selectedPartnerId(searchParams);
  return `/login?next=orders${partnerId ? `&partner=${partnerId}` : ''}`;
}
