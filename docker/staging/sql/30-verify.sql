DO $verify$
DECLARE r record; t text;
BEGIN
 SELECT * INTO STRICT r FROM pg_roles WHERE rolname='cashback_staging_runtime';
 IF r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls OR r.rolinherit
 OR EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid OR roleid=r.oid)
 OR EXISTS(SELECT FROM pg_class WHERE relowner=r.oid)
 OR EXISTS(SELECT FROM pg_namespace WHERE nspowner=r.oid)
 OR EXISTS(SELECT FROM pg_database WHERE datdba=r.oid)
 OR has_database_privilege(r.oid,current_database(),'CREATE') OR has_database_privilege(r.oid,current_database(),'TEMP')
 OR has_schema_privilege(r.oid,'public','CREATE') OR has_schema_privilege(r.oid,'staging_meta','USAGE')
 OR has_database_privilege(r.oid,'postgres','CONNECT') OR has_database_privilege(r.oid,'template1','CONNECT')
 OR has_column_privilege(r.oid,'users','balance','UPDATE') OR has_table_privilege(r.oid,'users','DELETE')
 OR NOT has_function_privilege(r.oid,'pg_catalog.pg_control_system()','EXECUTE')
 THEN RAISE EXCEPTION 'STAGING_RUNTIME_ACL_REFUSED'; END IF;
 FOREACH t IN ARRAY ARRAY['bonus_items','bonus_transfers'] LOOP
  IF has_table_privilege(r.oid,t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'STAGING_FINANCIAL_PRIVILEGE_REFUSED'; END IF;
 END LOOP;
 IF EXISTS(SELECT FROM pg_namespace WHERE nspname IN ('finance','finance_identity'))
 OR EXISTS(SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='account_uuid')
 OR EXISTS(SELECT FROM public.users) OR EXISTS(SELECT FROM public.bonus_items) OR EXISTS(SELECT FROM public.bonus_transfers)
 OR (SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE')<>20
 THEN RAISE EXCEPTION 'STAGING_SCHEMA_OR_SYNTHETIC_STATE_REFUSED'; END IF;
END $verify$;

-- Same read-only gate used at backend startup; generated/checked by validate.cjs.
DO $auth$ DECLARE v_auth_result record; BEGIN
 SELECT * INTO STRICT v_auth_result FROM (SELECT
 NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls OR r.rolinherit)
 AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid OR roleid=r.oid)
 AND NOT EXISTS(SELECT FROM pg_class WHERE relowner=r.oid)
 AND NOT EXISTS(SELECT FROM pg_namespace WHERE nspowner=r.oid)
 AND NOT EXISTS(SELECT FROM pg_database WHERE datdba=r.oid)
 AND NOT EXISTS(SELECT FROM pg_proc WHERE proowner=r.oid)
 AND NOT has_database_privilege(r.oid,current_database(),'CREATE,TEMP')
 AND NOT has_schema_privilege(r.oid,'public','CREATE')
 AND NOT has_schema_privilege(r.oid,'staging_meta','USAGE,CREATE')
 AND NOT has_database_privilege(r.oid,'postgres','CONNECT')
 AND NOT has_database_privilege(r.oid,'template1','CONNECT')
 AND NOT EXISTS(SELECT FROM (
 SELECT x.grantee FROM pg_database d CROSS JOIN LATERAL aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) x WHERE d.datname IN (current_database(),'postgres','template1')
 UNION ALL SELECT x.grantee FROM pg_namespace n CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) x WHERE n.nspname IN ('public','staging_meta')
 UNION ALL SELECT x.grantee FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault(CASE WHEN c.relkind='S' THEN 's'::"char" ELSE 'r'::"char" END,c.relowner))) x WHERE n.nspname IN ('public','staging_meta') AND c.relkind IN ('r','p','S','v','m','f')
 UNION ALL SELECT x.grantee FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(a.attacl) x WHERE n.nspname IN ('public','staging_meta') AND a.attnum>0 AND NOT a.attisdropped
 UNION ALL SELECT x.grantee FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x WHERE n.nspname IN ('public','staging_meta')
 UNION ALL SELECT x.grantee FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) x WHERE d.defaclnamespace=0 OR d.defaclnamespace IN (SELECT oid FROM pg_namespace WHERE nspname IN ('public','staging_meta'))
 UNION ALL SELECT x.grantee FROM (VALUES ('r'::"char"),('S'::"char"),('f'::"char")) t(kind) CROSS JOIN LATERAL aclexplode(coalesce((SELECT d.defaclacl FROM pg_default_acl d WHERE d.defaclrole='cashback_staging_schema'::regrole AND d.defaclnamespace=0 AND d.defaclobjtype=t.kind),acldefault(CASE WHEN t.kind='S' THEN 's'::"char" ELSE t.kind END,'cashback_staging_schema'::regrole))) x
 ) public_acl WHERE grantee=0) AS role_closed,
 NOT EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind IN ('r','p','S','i','v','m','f') AND c.relowner<>'cashback_staging_schema'::regrole)
 AND NOT EXISTS(SELECT FROM pg_namespace WHERE nspname IN ('finance','finance_identity'))
 AND NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.users'::regclass AND attname='account_uuid' AND NOT attisdropped) AS ownership_closed,
 NOT has_column_privilege(r.oid,'public.users','balance','UPDATE')
 AND NOT has_table_privilege(r.oid,'public.users','UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 AND NOT EXISTS(SELECT FROM pg_attribute a CROSS JOIN (VALUES('SELECT'),('INSERT'),('UPDATE'),('REFERENCES')) p(priv)
 WHERE a.attrelid IN ('public.bonus_items'::regclass,'public.bonus_transfers'::regclass) AND a.attnum>0 AND NOT a.attisdropped
 AND has_column_privilege(r.oid,a.attrelid,a.attnum,p.priv))
 AND NOT has_table_privilege(r.oid,'public.bonus_items','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 AND NOT has_table_privilege(r.oid,'public.bonus_transfers','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS financial_closed,
 NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid='public.users'::regclass AND a.attnum>0 AND NOT a.attisdropped
 AND has_column_privilege(r.oid,a.attrelid,a.attnum,'UPDATE') <> (a.attname=ANY(ARRAY['email','name','first_name','last_name','phone_e164','avatar_url','password','email_verified','email_token','email_token_expires_at','session_version','password_reset_digest','password_reset_expires_at','password_reset_session_version'])))
 AND NOT EXISTS(SELECT FROM (VALUES('SELECT'),('INSERT'),('UPDATE'),('DELETE')) p(priv) WHERE NOT has_table_privilege(r.oid,'public.auth_password_mail_jobs',p.priv))
 AND NOT has_table_privilege(r.oid,'public.auth_password_mail_jobs','TRUNCATE,REFERENCES,TRIGGER')
 AND has_table_privilege(r.oid,'public.auth_password_schema','SELECT')
 AND NOT has_table_privilege(r.oid,'public.auth_password_schema','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 AND NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid='public.auth_password_schema'::regclass AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege(r.oid,a.attrelid,a.attnum,'INSERT,UPDATE,REFERENCES')) AS auth_grants,
 (SELECT count(*)=1 AND min(version)=1 FROM public.auth_password_schema)
 AND NOT EXISTS(SELECT FROM (VALUES
 ('users','session_version','integer',true,'0'),
 ('users','password_reset_digest','bytea',false,NULL),
 ('users','password_reset_expires_at','timestamp with time zone',false,NULL),
 ('users','password_reset_session_version','integer',false,NULL),
 ('auth_password_schema','version','integer',true,NULL),
 ('auth_password_mail_jobs','id','uuid',true,NULL),
 ('auth_password_mail_jobs','kind','text',true,NULL),
 ('auth_password_mail_jobs','recipient_email','text',true,NULL),
 ('auth_password_mail_jobs','user_id','integer',false,NULL),
 ('auth_password_mail_jobs','locale','text',true,NULL),
 ('auth_password_mail_jobs','event_version','integer',false,NULL),
 ('auth_password_mail_jobs','state','text',true,'''pending''::text'),
 ('auth_password_mail_jobs','attempts','integer',true,'0'),
 ('auth_password_mail_jobs','created_at','timestamp with time zone',true,'clock_timestamp()'),
 ('auth_password_mail_jobs','available_at','timestamp with time zone',true,'clock_timestamp()'),
 ('auth_password_mail_jobs','expires_at','timestamp with time zone',true,NULL),
 ('auth_password_mail_jobs','started_at','timestamp with time zone',false,NULL),
 ('auth_password_mail_jobs','finished_at','timestamp with time zone',false,NULL)
 ) e(tab,col,typ,nn,def) LEFT JOIN pg_attribute a ON a.attrelid=to_regclass('public.'||e.tab) AND a.attname=e.col AND a.attnum>0 AND NOT a.attisdropped
 LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
 WHERE a.attname IS NULL OR format_type(a.atttypid,a.atttypmod)<>e.typ OR a.attnotnull<>e.nn OR pg_get_expr(d.adbin,d.adrelid) IS DISTINCT FROM e.def)
 AND EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.users'::regclass AND conname='CK_users_session_version_nonnegative' AND convalidated AND pg_get_constraintdef(oid)='CHECK ((session_version >= 0))')
 AND EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.users'::regclass AND contype='c' AND convalidated AND pg_get_constraintdef(oid)='CHECK ((balance = (0)::numeric))')
 AND EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.users'::regclass AND conname='CK_users_password_reset_slot' AND convalidated AND contype='c')
 AND NOT EXISTS(SELECT FROM (VALUES('UQ_users_password_reset_digest',true),('UQ_password_change_intent',true),('IDX_password_mail_pending',false)) e(name,uniq)
 LEFT JOIN pg_class c ON c.oid=to_regclass('public.'||quote_ident(e.name)) LEFT JOIN pg_index i ON i.indexrelid=c.oid
 WHERE c.oid IS NULL OR NOT i.indisvalid OR NOT i.indisready OR i.indisunique<>e.uniq OR i.indpred IS NULL)

 AND (SELECT count(*) FROM pg_attribute WHERE attrelid='public.auth_password_mail_jobs'::regclass AND attnum>0 AND NOT attisdropped)=13
 AND (SELECT count(*) FROM pg_attribute WHERE attrelid='public.auth_password_schema'::regclass AND attnum>0 AND NOT attisdropped)=1
 AND (SELECT count(*) FROM pg_constraint WHERE conrelid='public.auth_password_mail_jobs'::regclass)=8
 AND NOT EXISTS(SELECT FROM (VALUES
 ('auth_password_mail_jobs','auth_password_mail_jobs_kind_check','CHECK ((kind = ANY (ARRAY[''reset_request''::text, ''password_changed''::text])))'),
 ('auth_password_mail_jobs','auth_password_mail_jobs_locale_check','CHECK ((locale = ANY (ARRAY[''ru''::text, ''en''::text, ''de''::text, ''fr''::text])))'),
 ('auth_password_mail_jobs','auth_password_mail_jobs_event_version_check','CHECK ((event_version >= 0))'),
 ('auth_password_mail_jobs','auth_password_mail_jobs_state_check','CHECK ((state = ANY (ARRAY[''pending''::text, ''processing''::text, ''done''::text, ''failed''::text])))'),
 ('auth_password_mail_jobs','auth_password_mail_jobs_attempts_check','CHECK (((attempts >= 0) AND (attempts <= 3)))'),
 ('auth_password_mail_jobs','auth_password_mail_jobs_check','CHECK ((expires_at > created_at))'),
 ('auth_password_schema','auth_password_schema_version_check','CHECK ((version = 1))'),
 ('users','CK_users_password_reset_slot','CHECK ((((password_reset_digest IS NULL) AND (password_reset_expires_at IS NULL) AND (password_reset_session_version IS NULL)) OR ((password_reset_digest IS NOT NULL) AND (octet_length(password_reset_digest) = 32) AND (password_reset_expires_at IS NOT NULL) AND (password_reset_session_version IS NOT NULL) AND (password_reset_session_version >= 0))))')
 ) e(tab,name,def) LEFT JOIN pg_constraint c ON c.conrelid=to_regclass('public.'||e.tab) AND c.conname=e.name
 WHERE c.oid IS NULL OR c.contype<>'c' OR NOT c.convalidated OR pg_get_constraintdef(c.oid)<>e.def)
 AND NOT EXISTS(SELECT FROM (VALUES('auth_password_mail_jobs'),('auth_password_schema')) e(tab)
 WHERE NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid=to_regclass('public.'||e.tab) AND c.contype='p' AND c.convalidated AND c.conkey=ARRAY[1]::smallint[]))
 AND EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.auth_password_mail_jobs'::regclass AND contype='f' AND confrelid='public.users'::regclass AND confdeltype='n' AND conkey=ARRAY[4]::smallint[] AND confkey=ARRAY[1]::smallint[] AND convalidated)
 AND NOT EXISTS(SELECT FROM (VALUES('UQ_users_password_reset_digest','users',ARRAY['password_reset_digest'],'(password_reset_digest IS NOT NULL)'),('UQ_password_change_intent','auth_password_mail_jobs',ARRAY['user_id','event_version'], '(kind = ''password_changed''::text)'),('IDX_password_mail_pending','auth_password_mail_jobs',ARRAY['available_at','created_at','id'],'(state = ''pending''::text)')) e(name,tab,cols,pred)
 JOIN pg_index i ON i.indexrelid=to_regclass('public.'||quote_ident(e.name))
 WHERE i.indrelid<>to_regclass('public.'||e.tab) OR i.indexprs IS NOT NULL OR i.indnkeyatts<>cardinality(e.cols) OR pg_get_expr(i.indpred,i.indrelid)<>e.pred OR
 (SELECT array_agg(a.attname::text ORDER BY k.ord) FROM unnest(i.indkey) WITH ORDINALITY k(num,ord) JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.num)<>e.cols)
 AS auth_schema
 FROM pg_roles r WHERE r.rolname='cashback_staging_runtime') q;
 IF NOT (v_auth_result.role_closed AND v_auth_result.ownership_closed AND v_auth_result.financial_closed AND v_auth_result.auth_grants AND v_auth_result.auth_schema) THEN RAISE EXCEPTION 'STAGING_SCHEMA_PRIVILEGES_REFUSED'; END IF;
END $auth$;
