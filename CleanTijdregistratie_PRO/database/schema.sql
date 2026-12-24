-- CleanTijdregistratie_PRO: alle tabellen en indexen (PostgreSQL 14+). Gegenereerd door build_release.py.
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
CREATE INDEX ix_audit_log_entity_id ON audit_log (entity_id);
CREATE INDEX ix_audit_log_entity ON audit_log (entity);
CREATE TABLE client_actions (
	id VARCHAR(64) NOT NULL, 
	employee_id INTEGER NOT NULL, 
	kind VARCHAR(30) NOT NULL, 
	result JSON NOT NULL, 
	received_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_client_actions_employee_id ON client_actions (employee_id);
CREATE TABLE customers (
	id SERIAL NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	contact VARCHAR(200) NOT NULL, 
	phone VARCHAR(40) NOT NULL, 
	email VARCHAR(200) NOT NULL, 
	external_ref VARCHAR(60) NOT NULL, 
	active BOOLEAN NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE employees (
	id SERIAL NOT NULL, 
	personnel_number VARCHAR(30) NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	email VARCHAR(200) NOT NULL, 
	phone VARCHAR(40) NOT NULL, 
	function VARCHAR(100) NOT NULL, 
	contract_hours_week FLOAT NOT NULL, 
	hourly_wage NUMERIC(10, 2) NOT NULL, 
	travel_km_single FLOAT NOT NULL, 
	travel_allowance BOOLEAN NOT NULL, 
	start_date DATE, 
	active BOOLEAN NOT NULL, 
	note TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (personnel_number)
);

CREATE TABLE notifications (
	id SERIAL NOT NULL, 
	user_id INTEGER, 
	employee_id INTEGER, 
	title VARCHAR(200) NOT NULL, 
	body TEXT NOT NULL, 
	link VARCHAR(200) NOT NULL, 
	read_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_notifications_user_id ON notifications (user_id);
CREATE INDEX ix_notifications_employee_id ON notifications (employee_id);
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

CREATE TABLE pay_rates (
	id SERIAL NOT NULL, 
	valid_from DATE NOT NULL, 
	saturday_pct FLOAT NOT NULL, 
	sunday_pct FLOAT NOT NULL, 
	holiday_pct FLOAT NOT NULL, 
	night_pct FLOAT NOT NULL, 
	night_start VARCHAR(5) NOT NULL, 
	night_end VARCHAR(5) NOT NULL, 
	overtime_pct FLOAT NOT NULL, 
	overtime_after_week FLOAT NOT NULL, 
	overtime_basis VARCHAR(20) NOT NULL, 
	travel_per_km NUMERIC(6, 3) NOT NULL, 
	travel_max_km_day FLOAT NOT NULL, 
	note TEXT NOT NULL, 
	changed_by VARCHAR(200) NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (valid_from)
);

CREATE TABLE payroll_runs (
	id SERIAL NOT NULL, 
	kind VARCHAR(10) NOT NULL, 
	label VARCHAR(60) NOT NULL, 
	date_from DATE NOT NULL, 
	date_to DATE NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	totals JSON NOT NULL, 
	created_by VARCHAR(200) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE settings (
	key VARCHAR(80) NOT NULL, 
	value JSON NOT NULL, 
	PRIMARY KEY (key)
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

CREATE INDEX ix_stored_files_owner_type ON stored_files (owner_type);
CREATE INDEX ix_stored_files_owner_id ON stored_files (owner_id);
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

CREATE TABLE leave_requests (
	id SERIAL NOT NULL, 
	employee_id INTEGER NOT NULL, 
	kind VARCHAR(20) NOT NULL, 
	date_from DATE NOT NULL, 
	date_to DATE, 
	hours FLOAT NOT NULL, 
	note TEXT NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	decided_by VARCHAR(200) NOT NULL, 
	decided_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(employee_id) REFERENCES employees (id) ON DELETE CASCADE
);

CREATE INDEX ix_leave_requests_employee_id ON leave_requests (employee_id);
CREATE TABLE locations (
	id SERIAL NOT NULL, 
	customer_id INTEGER NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	address VARCHAR(300) NOT NULL, 
	postal_code VARCHAR(10) NOT NULL, 
	city VARCHAR(100) NOT NULL, 
	lat FLOAT, 
	lon FLOAT, 
	radius_m INTEGER, 
	qr_token VARCHAR(40) NOT NULL, 
	instructions TEXT NOT NULL, 
	checklist JSON NOT NULL, 
	budget_hours_week FLOAT NOT NULL, 
	active BOOLEAN NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(customer_id) REFERENCES customers (id) ON DELETE CASCADE, 
	UNIQUE (qr_token)
);

CREATE INDEX ix_locations_customer_id ON locations (customer_id);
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

CREATE TABLE wage_history (
	id SERIAL NOT NULL, 
	employee_id INTEGER NOT NULL, 
	valid_from DATE NOT NULL, 
	hourly_wage NUMERIC(10, 2) NOT NULL, 
	changed_by VARCHAR(200) NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(employee_id) REFERENCES employees (id) ON DELETE CASCADE
);

CREATE INDEX ix_wage_history_employee_id ON wage_history (employee_id);
CREATE TABLE week_sheets (
	id SERIAL NOT NULL, 
	employee_id INTEGER NOT NULL, 
	year INTEGER NOT NULL, 
	week INTEGER NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	remarks TEXT NOT NULL, 
	employee_signature_id INTEGER, 
	employee_signed_at TIMESTAMP WITH TIME ZONE, 
	manager_signature_id INTEGER, 
	manager_name VARCHAR(200) NOT NULL, 
	manager_signed_at TIMESTAMP WITH TIME ZONE, 
	reject_reason TEXT NOT NULL, 
	totals JSON NOT NULL, 
	mail_id INTEGER, 
	PRIMARY KEY (id), 
	UNIQUE (employee_id, year, week), 
	FOREIGN KEY(employee_id) REFERENCES employees (id) ON DELETE CASCADE
);

CREATE INDEX ix_week_sheets_employee_id ON week_sheets (employee_id);
CREATE TABLE location_codes (
	id SERIAL NOT NULL, 
	location_id INTEGER NOT NULL, 
	code VARCHAR(100) NOT NULL, 
	kind VARCHAR(10) NOT NULL, 
	label VARCHAR(100) NOT NULL, 
	active BOOLEAN NOT NULL, 
	serial VARCHAR(40) NOT NULL, 
	programmed_at TIMESTAMP WITH TIME ZONE, 
	tested_at TIMESTAMP WITH TIME ZONE, 
	last_scan_at TIMESTAMP WITH TIME ZONE, 
	replaced_by INTEGER, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(location_id) REFERENCES locations (id) ON DELETE CASCADE, 
	UNIQUE (code)
);

CREATE INDEX ix_location_codes_location_id ON location_codes (location_id);
CREATE TABLE shifts (
	id SERIAL NOT NULL, 
	employee_id INTEGER, 
	location_id INTEGER NOT NULL, 
	date DATE NOT NULL, 
	start VARCHAR(5) NOT NULL, 
	"end" VARCHAR(5) NOT NULL, 
	pause_min INTEGER NOT NULL, 
	task TEXT NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	published_at TIMESTAMP WITH TIME ZONE, 
	created_by VARCHAR(200) NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(employee_id) REFERENCES employees (id) ON DELETE SET NULL, 
	FOREIGN KEY(location_id) REFERENCES locations (id) ON DELETE CASCADE
);

CREATE INDEX ix_shifts_date ON shifts (date);
CREATE INDEX ix_shifts_location_id ON shifts (location_id);
CREATE INDEX ix_shifts_employee_id ON shifts (employee_id);
CREATE TABLE tasks (
	id SERIAL NOT NULL, 
	location_id INTEGER, 
	employee_id INTEGER, 
	title VARCHAR(200) NOT NULL, 
	description TEXT NOT NULL, 
	due_date DATE, 
	done_at TIMESTAMP WITH TIME ZONE, 
	done_by VARCHAR(200) NOT NULL, 
	done_note TEXT NOT NULL, 
	created_by VARCHAR(200) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(location_id) REFERENCES locations (id) ON DELETE CASCADE, 
	FOREIGN KEY(employee_id) REFERENCES employees (id) ON DELETE SET NULL
);

CREATE TABLE time_entries (
	id SERIAL NOT NULL, 
	employee_id INTEGER NOT NULL, 
	location_id INTEGER NOT NULL, 
	shift_id INTEGER, 
	work_date DATE NOT NULL, 
	start_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	end_at TIMESTAMP WITH TIME ZONE, 
	pause_min INTEGER NOT NULL, 
	source VARCHAR(20) NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	remarks TEXT NOT NULL, 
	manual_reason TEXT NOT NULL, 
	start_distance_m INTEGER, 
	end_distance_m INTEGER, 
	location_check VARCHAR(20) NOT NULL, 
	checklist JSON NOT NULL, 
	approved_by VARCHAR(200) NOT NULL, 
	approved_at TIMESTAMP WITH TIME ZONE, 
	external_ref VARCHAR(80) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(employee_id) REFERENCES employees (id) ON DELETE RESTRICT, 
	FOREIGN KEY(location_id) REFERENCES locations (id) ON DELETE RESTRICT, 
	FOREIGN KEY(shift_id) REFERENCES shifts (id) ON DELETE SET NULL
);

CREATE INDEX ix_time_entries_location_id ON time_entries (location_id);
CREATE UNIQUE INDEX uq_one_active_entry ON time_entries (employee_id) WHERE end_at IS NULL;
CREATE INDEX ix_time_entries_work_date ON time_entries (work_date);
CREATE INDEX ix_time_entries_employee_id ON time_entries (employee_id);
CREATE TABLE breaks (
	id SERIAL NOT NULL, 
	entry_id INTEGER NOT NULL, 
	start_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	end_at TIMESTAMP WITH TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(entry_id) REFERENCES time_entries (id) ON DELETE CASCADE
);

CREATE INDEX ix_breaks_entry_id ON breaks (entry_id);
CREATE TABLE entry_changes (
	id SERIAL NOT NULL, 
	entry_id INTEGER NOT NULL, 
	ts TIMESTAMP WITH TIME ZONE NOT NULL, 
	actor VARCHAR(200) NOT NULL, 
	reason TEXT NOT NULL, 
	before JSON NOT NULL, 
	after JSON NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(entry_id) REFERENCES time_entries (id) ON DELETE CASCADE
);

CREATE INDEX ix_entry_changes_entry_id ON entry_changes (entry_id);
