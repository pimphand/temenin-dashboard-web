SET LOCAL ROLE temenin_owner;

DROP FUNCTION temenin_api.mark_talent_application_email_sent(uuid);
DROP FUNCTION temenin_api.clear_talent_application_ktp(uuid,text);
DROP FUNCTION temenin_api.approve_talent_application(uuid);
DROP FUNCTION temenin_api.submit_talent_application(uuid,text,text,smallint,smallint,smallint,text[],text,text,text[]);
DROP VIEW temenin_api.admin_talent_applications;
DROP VIEW temenin_api.own_talent_applications;
DROP TABLE temenin_private.talent_applications;

RESET ROLE;
NOTIFY pgrst, 'reload schema';
