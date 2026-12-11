-- @query
INSERT INTO temenin_demo.categories (id, name, color, foreground, icon_markup, display_order)
SELECT item->>'id', item->>'name', item->>'color', item->>'fg', item->>'icon', position::smallint
FROM prototype_seed_import source
CROSS JOIN LATERAL jsonb_array_elements(source.payload->'categories') WITH ORDINALITY AS category(item, position)
WHERE source.seed_id = 'temenin-prototype-v1'
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name, color = EXCLUDED.color, foreground = EXCLUDED.foreground,
  icon_markup = EXCLUDED.icon_markup, display_order = EXCLUDED.display_order;

-- @query
INSERT INTO temenin_demo.partners (
  id, name, image_url, gender, rating, review_count, review_count_label,
  hourly_price, city, distance_km, online, age, languages, completed_activities,
  biography, active, verified
)
SELECT (item->>'id')::integer, item->>'name', item->>'imageUrl', item->>'gender',
  (item->>'rating')::numeric, (item->>'reviews')::integer, item->>'reviewsLabel',
  (item->>'price')::integer, item->>'city', (item->>'dist')::numeric,
  (item->>'online')::boolean, (item->>'age')::smallint, item->>'lang',
  (item->>'orders')::integer, item->>'bio', (item->>'active')::boolean,
  (item->>'verified')::boolean
FROM prototype_seed_import source
CROSS JOIN LATERAL jsonb_array_elements(source.payload->'partners') AS partner(item)
WHERE source.seed_id = 'temenin-prototype-v1'
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name, image_url = EXCLUDED.image_url,
  gender = EXCLUDED.gender, rating = EXCLUDED.rating,
  review_count = EXCLUDED.review_count, review_count_label = EXCLUDED.review_count_label,
  hourly_price = EXCLUDED.hourly_price, city = EXCLUDED.city,
  distance_km = EXCLUDED.distance_km, online = EXCLUDED.online,
  age = EXCLUDED.age, languages = EXCLUDED.languages,
  completed_activities = EXCLUDED.completed_activities,
  biography = EXCLUDED.biography, active = EXCLUDED.active,
  verified = EXCLUDED.verified;

-- @query
INSERT INTO temenin_demo.partner_categories (partner_id, category_id)
SELECT (partner.item->>'id')::integer, category.value
FROM prototype_seed_import source
CROSS JOIN LATERAL jsonb_array_elements(source.payload->'partners') AS partner(item)
CROSS JOIN LATERAL jsonb_array_elements_text(partner.item->'cats') AS category(value)
WHERE source.seed_id = 'temenin-prototype-v1'
ON CONFLICT DO NOTHING;

-- @query
INSERT INTO temenin_demo.reviews (id, author_name, avatar_url, stars, relative_time, body)
SELECT position::smallint, item->>'by', item->>'avatarUrl', (item->>'stars')::smallint,
  item->>'when', item->>'text'
FROM prototype_seed_import source
CROSS JOIN LATERAL jsonb_array_elements(source.payload->'reviews') WITH ORDINALITY AS review(item, position)
WHERE source.seed_id = 'temenin-prototype-v1'
ON CONFLICT (id) DO UPDATE SET
  author_name = EXCLUDED.author_name, avatar_url = EXCLUDED.avatar_url,
  stars = EXCLUDED.stars, relative_time = EXCLUDED.relative_time, body = EXCLUDED.body;

-- @query
INSERT INTO temenin_demo.customers (id, name, email, phone, avatar_url)
SELECT item->>'id', item->>'name', item->>'email', item->>'phone', item->>'avatarUrl'
FROM prototype_seed_import source
CROSS JOIN LATERAL jsonb_array_elements(source.payload->'customers') AS customer(item)
WHERE source.seed_id = 'temenin-prototype-v1'
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name, email = EXCLUDED.email, phone = EXCLUDED.phone,
  avatar_url = EXCLUDED.avatar_url;

-- @query
UPDATE temenin_demo.customers customer
SET avatar_url = source.payload->'customerProfile'->>'avatarUrl'
FROM prototype_seed_import source
WHERE source.seed_id = 'temenin-prototype-v1'
  AND customer.id = source.payload->'customerProfile'->>'customerId';

-- @query
INSERT INTO temenin_demo.payment_methods (code, brand_color, short_label, description)
SELECT item->>0, item->>1, item->>2, item->>3
FROM prototype_seed_import source
CROSS JOIN LATERAL jsonb_array_elements(source.payload->'paymentMethods') AS method(item)
WHERE source.seed_id = 'temenin-prototype-v1'
ON CONFLICT (code) DO UPDATE SET
  brand_color = EXCLUDED.brand_color, short_label = EXCLUDED.short_label,
  description = EXCLUDED.description;

-- @query
INSERT INTO temenin_demo.orders (
  id, customer_id, partner_id, category_id, service_date, start_time,
  duration_hours, meeting_place, note, payment_method, base_amount,
  service_fee, status, rated, admin_stage,
  tracking_progress, source_context
)
SELECT item->>'id', item->>'customerId', (item->>'pid')::integer,
  item->>'cat', (item->>'date')::date, (item->>'time')::time,
  (item->>'dur')::smallint, item->>'place', item->>'note', item->>'pay',
  (item->>'base')::integer, (item->>'fee')::integer,
  item->>'status', (item->>'rated')::boolean,
  nullif(item->>'adminStage', '')::smallint,
  nullif(item->>'trackProgress', '')::smallint, collection.source_context
FROM prototype_seed_import source
CROSS JOIN LATERAL (
  SELECT 'customer_orders'::text AS source_context, item
  FROM jsonb_array_elements(source.payload->'customerOrders') AS customer_order(item)
  UNION ALL
  SELECT 'admin_queue'::text, item
  FROM jsonb_array_elements(source.payload->'adminOrders') AS admin_order(item)
) AS collection
WHERE source.seed_id = 'temenin-prototype-v1'
ON CONFLICT (id) DO UPDATE SET
  customer_id = EXCLUDED.customer_id, partner_id = EXCLUDED.partner_id,
  category_id = EXCLUDED.category_id, service_date = EXCLUDED.service_date,
  start_time = EXCLUDED.start_time, duration_hours = EXCLUDED.duration_hours,
  meeting_place = EXCLUDED.meeting_place, note = EXCLUDED.note,
  payment_method = EXCLUDED.payment_method, base_amount = EXCLUDED.base_amount,
  service_fee = EXCLUDED.service_fee,
  status = EXCLUDED.status, rated = EXCLUDED.rated,
  admin_stage = EXCLUDED.admin_stage, tracking_progress = EXCLUDED.tracking_progress,
  source_context = EXCLUDED.source_context;

-- @query
INSERT INTO temenin_demo.notifications (id, title, body, relative_time, icon_markup)
SELECT position::smallint, item->>'t', item->>'p', item->>'w', item->>'ic'
FROM prototype_seed_import source
CROSS JOIN LATERAL jsonb_array_elements(source.payload->'notifications') WITH ORDINALITY AS notification(item, position)
WHERE source.seed_id = 'temenin-prototype-v1'
ON CONFLICT (id) DO UPDATE SET
  title = EXCLUDED.title, body = EXCLUDED.body,
  relative_time = EXCLUDED.relative_time, icon_markup = EXCLUDED.icon_markup;

-- @query
INSERT INTO temenin_demo.admin_notifications (order_id, relative_time)
SELECT item->>'oid', item->>'w'
FROM prototype_seed_import source
CROSS JOIN LATERAL jsonb_array_elements(source.payload->'adminNotifications') AS notification(item)
WHERE source.seed_id = 'temenin-prototype-v1'
ON CONFLICT (order_id) DO UPDATE SET
  relative_time = EXCLUDED.relative_time;

-- @query
INSERT INTO temenin_demo.info_pages (id, title, body_html)
SELECT item->>'id', item->>'title', item->>'bodyHtml'
FROM prototype_seed_import source
CROSS JOIN LATERAL jsonb_array_elements(source.payload->'infoPages') AS page(item)
WHERE source.seed_id = 'temenin-prototype-v1'
ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, body_html = EXCLUDED.body_html;

-- @query
SELECT setval(pg_get_serial_sequence('temenin_demo.partners', 'id'), COALESCE(MAX(id), 0) + 1, false)
FROM temenin_demo.partners;
