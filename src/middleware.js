import { cookieName, readSession } from './lib/session.js';
import { json } from './lib/http.js';
import { customerOrdersLoginPath, customerOrdersPath } from './lib/customer-routes.js';
import { getCustomerOrderEligibility } from './lib/postgrest.js';

function hasCookie(context, role) {
  return Boolean(context.cookies.get(cookieName(role))?.value);
}

export async function onRequest(context, next) {
  const { pathname } = context.url;
  const adminPage = pathname === '/admin' || pathname.startsWith('/admin/');
  const adminApi = pathname === '/api/admin' || pathname.startsWith('/api/admin/');
  const customerApi = pathname === '/api/customer' || pathname.startsWith('/api/customer/');
  const customerProfilePage = pathname === '/customer/profile';
  const customerOrdersPage = pathname === '/customer/orders';
  const talentApplicationPage = pathname === '/daftar-talent';
  const customerPage = customerProfilePage || customerOrdersPage || talentApplicationPage;
  const talentPage = /^\/talent\/(?:[1-9]\d*|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(pathname);
  const adminLogin = pathname === '/admin/login';
  const customerLogin = pathname === '/login' || pathname === '/customer/login';
  const partnerPage = pathname === '/mitra' || pathname === '/mitra/' || pathname === '/mitra/laporan' || pathname === '/mitra/pesanan' || pathname === '/mitra/profil';
  const requiredRole = adminApi || (adminPage && !adminLogin) ? 'admin' : customerApi || partnerPage || customerPage ? 'customer' : null;

  context.locals.customer = null;
  context.locals.admin = null;
  context.locals.customerOrderEligibility = null;

  const rolesToRead = new Set();
  if (requiredRole) {
    rolesToRead.add(requiredRole);
    const otherRole = requiredRole === 'admin' ? 'customer' : 'admin';
    if (hasCookie(context, otherRole)) rolesToRead.add(otherRole);
  }
  if (pathname === '/' || adminLogin || talentPage) {
    for (const role of ['customer', 'admin']) if (hasCookie(context, role)) rolesToRead.add(role);
  }
  if (customerLogin && hasCookie(context, 'customer')) rolesToRead.add('customer');

  let sessionLookupFailed = false;
  for (const role of rolesToRead) {
    try {
      context.locals[role] = await readSession(context, role);
    } catch {
      sessionLookupFailed = true;
    }
  }

  if (adminLogin) {
    if (context.locals.admin) return context.redirect('/admin');
  }
  if (pathname === '/' && context.locals.admin) return context.redirect('/admin');
  if (customerLogin && context.locals.customer) {
    const next = context.url.searchParams.get('next');
    return context.redirect(next === 'mitra' ? '/mitra' : next === 'talent-apply' ? '/daftar-talent' : next === 'profile' ? '/customer/profile' : next === 'orders' ? customerOrdersPath(context.url.searchParams) : '/');
  }

  if (requiredRole && !context.locals[requiredRole]) {
    const otherRole = requiredRole === 'admin' ? 'customer' : 'admin';
    if (context.locals[otherRole]) {
      return adminApi || customerApi ? json({ error: 'forbidden' }, 403) : new Response('Forbidden', { status: 403 });
    }
    if (sessionLookupFailed && hasCookie(context, requiredRole)) {
      return adminApi || customerApi ? json({ error: 'session_unavailable' }, 503) : new Response('Session service unavailable', { status: 503 });
    }
    return adminApi || customerApi ? json({ error: 'unauthorized' }, 401) : context.redirect(partnerPage ? '/login?next=mitra' : talentApplicationPage ? '/login?next=talent-apply' : customerProfilePage ? '/login?next=profile' : customerOrdersPage ? customerOrdersLoginPath(context.url.searchParams) : '/admin/login');
  }

  if ((pathname === '/' || customerOrdersPage) && context.locals.customer) {
    try {
      context.locals.customerOrderEligibility = await getCustomerOrderEligibility(context.locals.customer.id);
    } catch {
      context.locals.customerOrderEligibility = null;
    }
  }

  return next();
}
