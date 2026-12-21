-- CleanRittenregistratie_PRO: alle tabellen en indexen (PostgreSQL 14+). Gegenereerd door build_release.py.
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

CREATE INDEX ix_audit_log_entity ON audit_log (entity);
CREATE INDEX ix_audit_log_ts ON audit_log (ts);
CREATE INDEX ix_audit_log_entity_id ON audit_log (entity_id);
CREATE TABLE client_actions (
	id VARCHAR(64) NOT NULL, 
	driver_id INTEGER NOT NULL, 
	kind VARCHAR(30) NOT NULL, 
	result JSON NOT NULL, 
	received_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_client_actions_driver_id ON client_actions (driver_id);
CREATE TABLE drivers (
	id SERIAL NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	email VARCHAR(200) NOT NULL, 
	phone VARCHAR(40) NOT NULL, 
	personnel_number VARCHAR(30) NOT NULL, 
	license_expiry DATE, 
	reimburse_own_car BOOLEAN NOT NULL, 
	auto_enabled BOOLEAN NOT NULL, 
	auto_consent_at TIMESTAMP WITH TIME ZONE, 
	auto_consent_version VARCHAR(20) NOT NULL, 
	active BOOLEAN NOT NULL, 
	note TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE favorites (
	id SERIAL NOT NULL, 
	driver_id INTEGER, 
	name VARCHAR(120) NOT NULL, 
	address VARCHAR(300) NOT NULL, 
	lat FLOAT, 
	lon FLOAT, 
	tijd_location_id INTEGER, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_favorites_driver_id ON favorites (driver_id);
CREATE TABLE live_states (
	driver_id SERIAL NOT NULL, 
	vehicle_id INTEGER, 
	trip_id INTEGER, 
	status VARCHAR(20) NOT NULL, 
	lat FLOAT, 
	lon FLOAT, 
	speed_kmh FLOAT, 
	place_id INTEGER, 
	problem VARCHAR(200) NOT NULL, 
	at TIMESTAMP WITH TIME ZONE, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (driver_id)
);

CREATE TABLE notifications (
	id SERIAL NOT NULL, 
	user_id INTEGER, 
	driver_id INTEGER, 
	title VARCHAR(200) NOT NULL, 
	body TEXT NOT NULL, 
	link VARCHAR(200) NOT NULL, 
	read_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_notifications_driver_id ON notifications (driver_id);
CREATE INDEX ix_notifications_user_id ON notifications (user_id);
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

CREATE TABLE places (
	id SERIAL NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	category VARCHAR(20) NOT NULL, 
	company VARCHAR(200) NOT NULL, 
	street VARCHAR(200) NOT NULL, 
	house_number VARCHAR(20) NOT NULL, 
	postcode VARCHAR(10) NOT NULL, 
	city VARCHAR(100) NOT NULL, 
	object_number VARCHAR(40) NOT NULL, 
	location_type VARCHAR(60) NOT NULL, 
	lat FLOAT, 
	lon FLOAT, 
	radius_m INTEGER, 
	driver_id INTEGER, 
	source VARCHAR(20) NOT NULL, 
	external_ref VARCHAR(60) NOT NULL, 
	tijd_location_id INTEGER, 
	visit_days JSON NOT NULL, 
	visit_start VARCHAR(5) NOT NULL, 
	active BOOLEAN NOT NULL, 
	visits INTEGER NOT NULL, 
	last_visit TIMESTAMP WITH TIME ZONE, 
	note TEXT NOT NULL, 
	created_by VARCHAR(200) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_places_driver_id ON places (driver_id);
CREATE INDEX ix_places_external_ref ON places (external_ref);
CREATE INDEX ix_places_category ON places (category);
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

CREATE TABLE planned_visits (
	id SERIAL NOT NULL, 
	place_id INTEGER NOT NULL, 
	driver_id INTEGER, 
	visit_date DATE NOT NULL, 
	start_time VARCHAR(5) NOT NULL, 
	end_time VARCHAR(5) NOT NULL, 
	note VARCHAR(300) NOT NULL, 
	source VARCHAR(20) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(place_id) REFERENCES places (id) ON DELETE CASCADE
);

CREATE INDEX ix_planned_visits_visit_date ON planned_visits (visit_date);
CREATE INDEX ix_planned_visits_place_id ON planned_visits (place_id);
CREATE INDEX ix_planned_visits_driver_id ON planned_visits (driver_id);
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

CREATE TABLE vehicles (
	id SERIAL NOT NULL, 
	plate VARCHAR(12) NOT NULL, 
	brand VARCHAR(80) NOT NULL, 
	model VARCHAR(120) NOT NULL, 
	vehicle_type VARCHAR(60) NOT NULL, 
	fuel VARCHAR(60) NOT NULL, 
	color VARCHAR(40) NOT NULL, 
	vin VARCHAR(17) NOT NULL, 
	first_admission DATE, 
	apk_expiry DATE, 
	catalog_price NUMERIC(12, 2), 
	co2 INTEGER, 
	seats INTEGER, 
	mass_empty INTEGER, 
	ownership VARCHAR(20) NOT NULL, 
	lessor VARCHAR(120) NOT NULL, 
	contract_number VARCHAR(60) NOT NULL, 
	lease_end DATE, 
	insurer VARCHAR(120) NOT NULL, 
	policy_number VARCHAR(60) NOT NULL, 
	insurance_expiry DATE, 
	fuel_card VARCHAR(60) NOT NULL, 
	available_from DATE, 
	available_until DATE, 
	driver_id INTEGER, 
	start_km INTEGER NOT NULL, 
	service_due_date DATE, 
	service_due_km INTEGER, 
	bijtelling_pct FLOAT, 
	no_private_use BOOLEAN NOT NULL, 
	rdw JSON NOT NULL, 
	rdw_checked_at TIMESTAMP WITH TIME ZONE, 
	active BOOLEAN NOT NULL, 
	note TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (plate), 
	FOREIGN KEY(driver_id) REFERENCES drivers (id) ON DELETE SET NULL
);

CREATE TABLE hardware_devices (
	id SERIAL NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	kind VARCHAR(20) NOT NULL, 
	device_ident VARCHAR(64) NOT NULL, 
	token_hash VARCHAR(128) NOT NULL, 
	vehicle_id INTEGER, 
	active BOOLEAN NOT NULL, 
	last_seen TIMESTAMP WITH TIME ZONE, 
	accepted INTEGER NOT NULL, 
	discarded INTEGER NOT NULL, 
	auto_trips BOOLEAN NOT NULL, 
	driver_id INTEGER, 
	auto_state JSON NOT NULL, 
	last_odometer_km FLOAT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (device_ident), 
	FOREIGN KEY(vehicle_id) REFERENCES vehicles (id) ON DELETE SET NULL, 
	FOREIGN KEY(driver_id) REFERENCES drivers (id) ON DELETE SET NULL
);

CREATE TABLE trips (
	id SERIAL NOT NULL, 
	number VARCHAR(20) NOT NULL, 
	vehicle_id INTEGER NOT NULL, 
	driver_id INTEGER NOT NULL, 
	status VARCHAR(12) NOT NULL, 
	kind VARCHAR(30) NOT NULL, 
	fiscal VARCHAR(10) NOT NULL, 
	trip_date DATE NOT NULL, 
	start_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	end_at TIMESTAMP WITH TIME ZONE, 
	start_km INTEGER NOT NULL, 
	end_km INTEGER, 
	start_address VARCHAR(300) NOT NULL, 
	end_address VARCHAR(300) NOT NULL, 
	purpose VARCHAR(300) NOT NULL, 
	customer VARCHAR(200) NOT NULL, 
	route_deviation VARCHAR(300) NOT NULL, 
	private_detour_km INTEGER NOT NULL, 
	gps_enabled BOOLEAN NOT NULL, 
	gps_km FLOAT, 
	source VARCHAR(20) NOT NULL, 
	warnings JSON NOT NULL, 
	approved BOOLEAN NOT NULL, 
	approved_by VARCHAR(200) NOT NULL, 
	time_entry_ref VARCHAR(40) NOT NULL, 
	auto BOOLEAN NOT NULL, 
	via VARCHAR(20) NOT NULL, 
	start_lat FLOAT, 
	start_lon FLOAT, 
	end_lat FLOAT, 
	end_lon FLOAT, 
	start_place_id INTEGER, 
	end_place_id INTEGER, 
	start_km_source VARCHAR(10) NOT NULL, 
	end_km_source VARCHAR(10) NOT NULL, 
	temp_stops INTEGER NOT NULL, 
	temp_stop_min INTEGER NOT NULL, 
	confirm JSON NOT NULL, 
	note TEXT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (number), 
	FOREIGN KEY(vehicle_id) REFERENCES vehicles (id), 
	FOREIGN KEY(driver_id) REFERENCES drivers (id)
);

CREATE INDEX ix_trips_driver_id ON trips (driver_id);
CREATE INDEX ix_trips_start_place_id ON trips (start_place_id);
CREATE INDEX ix_trips_end_place_id ON trips (end_place_id);
CREATE UNIQUE INDEX uq_active_trip_driver ON trips (driver_id) WHERE status = 'actief';
CREATE INDEX ix_trips_vehicle_id ON trips (vehicle_id);
CREATE INDEX ix_trips_trip_date ON trips (trip_date);
CREATE UNIQUE INDEX uq_active_trip_vehicle ON trips (vehicle_id) WHERE status = 'actief';
CREATE TABLE vehicle_documents (
	id SERIAL NOT NULL, 
	vehicle_id INTEGER NOT NULL, 
	kind VARCHAR(40) NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	file_id INTEGER, 
	expires DATE, 
	note TEXT NOT NULL, 
	created_by VARCHAR(200) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(vehicle_id) REFERENCES vehicles (id) ON DELETE CASCADE
);

CREATE INDEX ix_vehicle_documents_vehicle_id ON vehicle_documents (vehicle_id);
CREATE TABLE vehicle_drivers (
	vehicle_id INTEGER NOT NULL, 
	driver_id INTEGER NOT NULL, 
	PRIMARY KEY (vehicle_id, driver_id), 
	FOREIGN KEY(vehicle_id) REFERENCES vehicles (id) ON DELETE CASCADE, 
	FOREIGN KEY(driver_id) REFERENCES drivers (id) ON DELETE CASCADE
);

CREATE TABLE vehicle_links (
	id SERIAL NOT NULL, 
	vehicle_id INTEGER NOT NULL, 
	kind VARCHAR(20) NOT NULL, 
	identifier VARCHAR(120) NOT NULL, 
	label VARCHAR(120) NOT NULL, 
	created_by VARCHAR(200) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_vehicle_link UNIQUE (kind, identifier), 
	FOREIGN KEY(vehicle_id) REFERENCES vehicles (id) ON DELETE CASCADE
);

CREATE INDEX ix_vehicle_links_vehicle_id ON vehicle_links (vehicle_id);
CREATE TABLE expenses (
	id SERIAL NOT NULL, 
	vehicle_id INTEGER, 
	driver_id INTEGER, 
	trip_id INTEGER, 
	expense_date DATE NOT NULL, 
	category VARCHAR(20) NOT NULL, 
	amount NUMERIC(12, 2) NOT NULL, 
	vat NUMERIC(12, 2) NOT NULL, 
	liters NUMERIC(10, 2), 
	odometer INTEGER, 
	supplier VARCHAR(200) NOT NULL, 
	payment VARCHAR(20) NOT NULL, 
	file_id INTEGER, 
	ocr JSON NOT NULL, 
	status VARCHAR(12) NOT NULL, 
	decided_by VARCHAR(200) NOT NULL, 
	note TEXT NOT NULL, 
	created_by VARCHAR(200) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(vehicle_id) REFERENCES vehicles (id) ON DELETE SET NULL, 
	FOREIGN KEY(driver_id) REFERENCES drivers (id) ON DELETE SET NULL, 
	FOREIGN KEY(trip_id) REFERENCES trips (id) ON DELETE SET NULL
);

CREATE INDEX ix_expenses_vehicle_id ON expenses (vehicle_id);
CREATE INDEX ix_expenses_driver_id ON expenses (driver_id);
CREATE INDEX ix_expenses_expense_date ON expenses (expense_date);
CREATE TABLE odometer_readings (
	id SERIAL NOT NULL, 
	vehicle_id INTEGER NOT NULL, 
	trip_id INTEGER, 
	kind VARCHAR(10) NOT NULL, 
	km INTEGER NOT NULL, 
	file_id INTEGER, 
	photo_hash VARCHAR(64) NOT NULL, 
	ocr_value INTEGER, 
	ocr_confidence FLOAT, 
	corrected BOOLEAN NOT NULL, 
	warnings JSON NOT NULL, 
	created_by VARCHAR(200) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(vehicle_id) REFERENCES vehicles (id) ON DELETE CASCADE, 
	FOREIGN KEY(trip_id) REFERENCES trips (id) ON DELETE SET NULL
);

CREATE INDEX ix_odometer_readings_vehicle_id ON odometer_readings (vehicle_id);
CREATE INDEX ix_odometer_readings_trip_id ON odometer_readings (trip_id);
CREATE INDEX ix_odometer_readings_photo_hash ON odometer_readings (photo_hash);
CREATE TABLE trip_points (
	id SERIAL NOT NULL, 
	trip_id INTEGER NOT NULL, 
	at TIMESTAMP WITH TIME ZONE NOT NULL, 
	lat FLOAT NOT NULL, 
	lon FLOAT NOT NULL, 
	accuracy FLOAT, 
	speed FLOAT, 
	source VARCHAR(12) NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(trip_id) REFERENCES trips (id) ON DELETE CASCADE
);

CREATE INDEX ix_trip_points_trip_id ON trip_points (trip_id);
CREATE TABLE trip_stops (
	id SERIAL NOT NULL, 
	trip_id INTEGER NOT NULL, 
	at TIMESTAMP WITH TIME ZONE NOT NULL, 
	address VARCHAR(300) NOT NULL, 
	note VARCHAR(300) NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(trip_id) REFERENCES trips (id) ON DELETE CASCADE
);

CREATE INDEX ix_trip_stops_trip_id ON trip_stops (trip_id);
