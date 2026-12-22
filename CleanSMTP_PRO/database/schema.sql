-- CleanSMTP_PRO: alle tabellen en indexen (PostgreSQL 14+). Gegenereerd door build_release.py.
-- Normaal maakt 'python -m app.manage init-db' deze tabellen zelf aan; dit script is voor handmatige installatie.

CREATE TABLE api_keys (
	id SERIAL NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	prefix VARCHAR(16) NOT NULL, 
	key_hash VARCHAR(128) NOT NULL, 
	scopes JSON NOT NULL, 
	created_by VARCHAR(200) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	last_used TIMESTAMP WITH TIME ZONE, 
	revoked BOOLEAN NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (key_hash)
);

CREATE TABLE audit_log (
	id SERIAL NOT NULL, 
	ts TIMESTAMP WITH TIME ZONE NOT NULL, 
	actor VARCHAR(200) NOT NULL, 
	action VARCHAR(80) NOT NULL, 
	entity VARCHAR(60), 
	entity_id VARCHAR(60), 
	before JSON, 
	after JSON, 
	ip VARCHAR(64) NOT NULL, 
	level VARCHAR(15) NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_audit_log_ts ON audit_log (ts);
CREATE INDEX ix_audit_log_entity ON audit_log (entity);
CREATE INDEX ix_audit_log_entity_id ON audit_log (entity_id);
CREATE TABLE contact_lists (
	id SERIAL NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	description TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (name)
);

CREATE TABLE contacts (
	id SERIAL NOT NULL, 
	email VARCHAR(254) NOT NULL, 
	first_name VARCHAR(100) NOT NULL, 
	last_name VARCHAR(100) NOT NULL, 
	company VARCHAR(200) NOT NULL, 
	basis VARCHAR(20) NOT NULL, 
	consent_source VARCHAR(200) NOT NULL, 
	consent_text TEXT NOT NULL, 
	consent_at TIMESTAMP WITH TIME ZONE, 
	consent_ip VARCHAR(64) NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	token VARCHAR(64) NOT NULL, 
	unsubscribed_at TIMESTAMP WITH TIME ZONE, 
	note TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (email), 
	UNIQUE (token)
);

CREATE TABLE events (
	id SERIAL NOT NULL, 
	ts TIMESTAMP WITH TIME ZONE NOT NULL, 
	kind VARCHAR(30) NOT NULL, 
	message_id INTEGER, 
	campaign_id INTEGER, 
	account_id INTEGER, 
	email VARCHAR(254) NOT NULL, 
	detail TEXT NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_events_kind ON events (kind);
CREATE INDEX ix_events_ts ON events (ts);
CREATE INDEX ix_events_message_id ON events (message_id);
CREATE INDEX ix_events_campaign_id ON events (campaign_id);
CREATE TABLE outgoing_mail (
	id SERIAL NOT NULL, 
	"to" VARCHAR(300) NOT NULL, 
	subject VARCHAR(300) NOT NULL, 
	body TEXT NOT NULL, 
	attachments JSON NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	via VARCHAR(30) NOT NULL, 
	error TEXT NOT NULL, 
	ref VARCHAR(80) NOT NULL, 
	created_by VARCHAR(200) NOT NULL, 
	approved_by VARCHAR(200) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	sent_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id)
);

CREATE TABLE sender_domains (
	id SERIAL NOT NULL, 
	domain VARCHAR(200) NOT NULL, 
	dkim_selector VARCHAR(63) NOT NULL, 
	dkim_private TEXT, 
	dkim_public TEXT NOT NULL, 
	dkim_sign BOOLEAN NOT NULL, 
	check_result JSON, 
	checked_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (domain)
);

CREATE TABLE settings (
	key VARCHAR(80) NOT NULL, 
	value JSON NOT NULL, 
	PRIMARY KEY (key)
);

CREATE TABLE smtp_accounts (
	id SERIAL NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	host VARCHAR(200) NOT NULL, 
	port INTEGER NOT NULL, 
	security VARCHAR(10) NOT NULL, 
	username VARCHAR(200) NOT NULL, 
	password TEXT, 
	from_email VARCHAR(200) NOT NULL, 
	from_name VARCHAR(200) NOT NULL, 
	reply_to VARCHAR(200) NOT NULL, 
	return_path VARCHAR(200) NOT NULL, 
	limit_hour INTEGER NOT NULL, 
	limit_day INTEGER NOT NULL, 
	purpose VARCHAR(20) NOT NULL, 
	active BOOLEAN NOT NULL, 
	note TEXT NOT NULL, 
	last_test_at TIMESTAMP WITH TIME ZONE, 
	last_test_ok BOOLEAN, 
	last_test_msg TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE stored_files (
	id SERIAL NOT NULL, 
	owner_type VARCHAR(40) NOT NULL, 
	owner_id INTEGER NOT NULL, 
	category VARCHAR(60) NOT NULL, 
	filename VARCHAR(255) NOT NULL, 
	mime VARCHAR(100) NOT NULL, 
	size INTEGER NOT NULL, 
	sha256 VARCHAR(64) NOT NULL, 
	path VARCHAR(300) NOT NULL, 
	note TEXT NOT NULL, 
	created_by VARCHAR(200) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_stored_files_owner_id ON stored_files (owner_id);
CREATE INDEX ix_stored_files_owner_type ON stored_files (owner_type);
CREATE TABLE suppressions (
	id SERIAL NOT NULL, 
	email VARCHAR(254) NOT NULL, 
	reason VARCHAR(20) NOT NULL, 
	detail TEXT NOT NULL, 
	created_by VARCHAR(200) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (email)
);

CREATE TABLE templates (
	id SERIAL NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	subject VARCHAR(300) NOT NULL, 
	mode VARCHAR(10) NOT NULL, 
	blocks JSON NOT NULL, 
	html TEXT NOT NULL, 
	text TEXT NOT NULL, 
	updated_by VARCHAR(200) NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE users (
	id SERIAL NOT NULL, 
	email VARCHAR(200) NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	role VARCHAR(30) NOT NULL, 
	password_hash VARCHAR(200) NOT NULL, 
	pin_hash VARCHAR(200), 
	totp_secret TEXT, 
	totp_enabled BOOLEAN NOT NULL, 
	language VARCHAR(5) NOT NULL, 
	person_id INTEGER, 
	active BOOLEAN NOT NULL, 
	failed_logins INTEGER NOT NULL, 
	locked_until TIMESTAMP WITH TIME ZONE, 
	last_login TIMESTAMP WITH TIME ZONE, 
	must_change_password BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (email)
);

CREATE TABLE webhooks (
	id SERIAL NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	url VARCHAR(500) NOT NULL, 
	events JSON NOT NULL, 
	secret TEXT, 
	active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE campaigns (
	id SERIAL NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	subject VARCHAR(300) NOT NULL, 
	account_id INTEGER, 
	template_id INTEGER, 
	mode VARCHAR(10) NOT NULL, 
	blocks JSON NOT NULL, 
	html TEXT NOT NULL, 
	text TEXT NOT NULL, 
	list_ids JSON NOT NULL, 
	attachments JSON NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	scheduled_at TIMESTAMP WITH TIME ZONE, 
	created_by VARCHAR(200) NOT NULL, 
	submitted_by VARCHAR(200) NOT NULL, 
	approved_by VARCHAR(200) NOT NULL, 
	approved_at TIMESTAMP WITH TIME ZONE, 
	started_at TIMESTAMP WITH TIME ZONE, 
	finished_at TIMESTAMP WITH TIME ZONE, 
	recipients INTEGER NOT NULL, 
	skipped JSON, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(account_id) REFERENCES smtp_accounts (id) ON DELETE SET NULL, 
	FOREIGN KEY(template_id) REFERENCES templates (id) ON DELETE SET NULL
);

CREATE TABLE device_tokens (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	token_hash VARCHAR(128) NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	pin_failures INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	last_used TIMESTAMP WITH TIME ZONE, 
	revoked BOOLEAN NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	UNIQUE (token_hash)
);

CREATE TABLE list_members (
	list_id INTEGER NOT NULL, 
	contact_id INTEGER NOT NULL, 
	added_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (list_id, contact_id), 
	FOREIGN KEY(list_id) REFERENCES contact_lists (id) ON DELETE CASCADE, 
	FOREIGN KEY(contact_id) REFERENCES contacts (id) ON DELETE CASCADE
);

CREATE INDEX ix_list_members_contact_id ON list_members (contact_id);
CREATE TABLE user_sessions (
	id VARCHAR(40) NOT NULL, 
	user_id INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	last_seen TIMESTAMP WITH TIME ZONE NOT NULL, 
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	ip VARCHAR(64) NOT NULL, 
	user_agent VARCHAR(300) NOT NULL, 
	method VARCHAR(20) NOT NULL, 
	revoked BOOLEAN NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE webhook_deliveries (
	id SERIAL NOT NULL, 
	webhook_id INTEGER NOT NULL, 
	event VARCHAR(30) NOT NULL, 
	payload JSON NOT NULL, 
	status VARCHAR(15) NOT NULL, 
	attempts INTEGER NOT NULL, 
	next_attempt_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	response_code INTEGER, 
	error TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(webhook_id) REFERENCES webhooks (id) ON DELETE CASCADE
);

CREATE INDEX ix_webhook_deliveries_webhook_id ON webhook_deliveries (webhook_id);
CREATE INDEX ix_webhook_deliveries_status ON webhook_deliveries (status);
CREATE INDEX ix_webhook_deliveries_created_at ON webhook_deliveries (created_at);
CREATE TABLE messages (
	id SERIAL NOT NULL, 
	campaign_id INTEGER, 
	account_id INTEGER, 
	contact_id INTEGER, 
	api_key_id INTEGER, 
	to_email VARCHAR(254) NOT NULL, 
	to_name VARCHAR(200) NOT NULL, 
	subject VARCHAR(300) NOT NULL, 
	html TEXT NOT NULL, 
	text TEXT NOT NULL, 
	attachments JSON NOT NULL, 
	transactional BOOLEAN NOT NULL, 
	ref VARCHAR(120) NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	attempts INTEGER NOT NULL, 
	next_attempt_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	last_error TEXT NOT NULL, 
	smtp_response TEXT NOT NULL, 
	message_id VARCHAR(250) NOT NULL, 
	bounced BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	sent_at TIMESTAMP WITH TIME ZONE, 
	finished_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(campaign_id) REFERENCES campaigns (id) ON DELETE CASCADE, 
	FOREIGN KEY(account_id) REFERENCES smtp_accounts (id) ON DELETE SET NULL, 
	FOREIGN KEY(contact_id) REFERENCES contacts (id) ON DELETE SET NULL
);

CREATE INDEX ix_messages_next_attempt_at ON messages (next_attempt_at);
CREATE INDEX ix_messages_created_at ON messages (created_at);
CREATE INDEX ix_messages_queue ON messages (status, next_attempt_at);
CREATE INDEX ix_messages_status ON messages (status);
CREATE INDEX ix_messages_to_email ON messages (to_email);
CREATE INDEX ix_messages_account_id ON messages (account_id);
CREATE INDEX ix_messages_finished_at ON messages (finished_at);
CREATE INDEX ix_messages_campaign_id ON messages (campaign_id);
CREATE INDEX ix_messages_sent_at ON messages (sent_at);
