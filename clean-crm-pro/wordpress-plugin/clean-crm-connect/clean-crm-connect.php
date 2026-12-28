<?php
/**
 * Plugin Name:       CLEAN CRM Connect
 * Description:       Verbindt deze website met CLEAN CRM PRO: offerteaanvragen, contactformulieren, afspraken, landingspagina's, metingen met toestemming en toegang tot het klantenportaal.
 * Version:           1.0.0
 * Requires at least: 6.2
 * Requires PHP:      7.4
 * Author:            Clean Schoonmaakbedrijf B.V.
 * Author URI:        https://www.cleanschoonmaakbedrijf.nl
 * License:           GPL-2.0-or-later
 * Text Domain:       clean-crm-connect
 */

defined( 'ABSPATH' ) || exit;

define( 'CLEAN_CRM_VERSION', '1.0.0' );
define( 'CLEAN_CRM_FILE', __FILE__ );
define( 'CLEAN_CRM_DIR', plugin_dir_path( __FILE__ ) );
define( 'CLEAN_CRM_URL', plugin_dir_url( __FILE__ ) );

require_once CLEAN_CRM_DIR . 'includes/crm.php';
require_once CLEAN_CRM_DIR . 'includes/forms.php';
require_once CLEAN_CRM_DIR . 'includes/tracking.php';
require_once CLEAN_CRM_DIR . 'includes/landing.php';
if ( is_admin() ) {
	require_once CLEAN_CRM_DIR . 'includes/admin.php';
}

register_activation_hook( __FILE__, 'clean_crm_activate' );
register_deactivation_hook( __FILE__, 'clean_crm_deactivate' );
add_action( 'plugins_loaded', 'clean_crm_maybe_upgrade' );

/** Alle instellingen met hun standaardwaarde. Niets staat aan voordat een beheerder het aanzet. */
function clean_crm_defaults() {
	return array(
		'url'        => '',
		'forms'      => array(),
		'track'      => false,
		'banner'     => false,
		'privacy'    => '',
		'ga4'        => '',
		'gtm'        => '',
		'meta'       => '',
		'tiktok'     => '',
		'linkedin'   => '',
		'fallback'   => get_option( 'admin_email' ),
		'portal'     => true,
	);
}

function clean_crm_opt( $key = null ) {
	$all = wp_parse_args( (array) get_option( 'clean_crm', array() ), clean_crm_defaults() );
	return null === $key ? $all : ( isset( $all[ $key ] ) ? $all[ $key ] : null );
}

function clean_crm_table() {
	global $wpdb;
	return $wpdb->prefix . 'clean_crm_queue';
}

function clean_crm_activate() {
	clean_crm_install();
	if ( ! wp_next_scheduled( 'clean_crm_retry' ) ) {
		wp_schedule_event( time() + 300, 'clean_crm_ten', 'clean_crm_retry' );
	}
}

function clean_crm_deactivate() {
	wp_clear_scheduled_hook( 'clean_crm_retry' );
}

function clean_crm_install() {
	global $wpdb;
	require_once ABSPATH . 'wp-admin/includes/upgrade.php';
	$table   = clean_crm_table();
	$charset = $wpdb->get_charset_collate();
	dbDelta(
		"CREATE TABLE $table (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  created datetime NOT NULL,
  next_try datetime NOT NULL,
  tries smallint(5) unsigned NOT NULL DEFAULT 0,
  path varchar(60) NOT NULL,
  payload longtext NOT NULL,
  error varchar(300) NOT NULL DEFAULT '',
  PRIMARY KEY  (id),
  KEY next_try (next_try)
) $charset;"
	);
	update_option( 'clean_crm_db', CLEAN_CRM_VERSION, false );
}

function clean_crm_maybe_upgrade() {
	if ( get_option( 'clean_crm_db' ) !== CLEAN_CRM_VERSION ) {
		clean_crm_install();
	}
}
