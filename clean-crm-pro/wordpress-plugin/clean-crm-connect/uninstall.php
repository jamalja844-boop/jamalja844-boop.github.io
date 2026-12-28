<?php
defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

global $wpdb;
wp_clear_scheduled_hook( 'clean_crm_retry' );
foreach ( array( 'clean_crm', 'clean_crm_key', 'clean_crm_db', 'clean_crm_notes' ) as $clean_o ) {
	delete_option( $clean_o );
}
// Aanvragen die nog wachten zijn al per e-mail gemeld. Landingspagina's blijven als gewone pagina's bestaan.
$wpdb->query( 'DROP TABLE IF EXISTS ' . $wpdb->prefix . 'clean_crm_queue' ); // phpcs:ignore
