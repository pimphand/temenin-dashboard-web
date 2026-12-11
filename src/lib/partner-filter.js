const statusMatchers = {
  active: (partner) => partner.active === true,
  inactive: (partner) => partner.active === false,
  verified: (partner) => partner.verified === true,
  unverified: (partner) => partner.verified === false,
};

export function filterPartners(partners, query = '', status = '', categoryId = '') {
  const normalizedQuery = query.trim().toLocaleLowerCase('id-ID');
  const statusMatcher = statusMatchers[status] ?? null;
  return partners.filter((partner) => {
    if (statusMatcher && !statusMatcher(partner)) return false;
    if (categoryId && !(partner.category_ids ?? []).includes(categoryId)) return false;
    if (!normalizedQuery) return true;
    return [partner.name, partner.city, partner.gender, partner.languages, (partner.category_names ?? []).join(' ')]
      .some((value) => String(value || '').toLocaleLowerCase('id-ID').includes(normalizedQuery));
  });
}
