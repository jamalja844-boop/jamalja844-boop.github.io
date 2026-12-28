<?php
defined( 'ABSPATH' ) || exit;

add_action( 'rest_api_init', 'clean_crm_event_route' );
add_action( 'wp_enqueue_scripts', 'clean_crm_register_assets', 5 );
add_action( 'wp_enqueue_scripts', 'clean_crm_maybe_assets', 20 );

const CLEAN_CRM_COOKIE = 'clean_herkomst';

function clean_crm_register_assets() {
	wp_register_style( 'clean-crm', CLEAN_CRM_URL . 'assets/clean.css', array(), CLEAN_CRM_VERSION );
	wp_register_script( 'clean-crm', CLEAN_CRM_URL . 'assets/clean.js', array(), CLEAN_CRM_VERSION, array( 'in_footer' => true, 'strategy' => 'defer' ) );
	$o = clean_crm_opt();
	wp_add_inline_script(
		'clean-crm',
		'window.cleanCrm=' . wp_json_encode(
			array(
				'track'    => (bool) $o['track'],
				'event'    => rest_url( 'clean-crm/v1/event' ),
				'landing'  => function_exists( 'clean_crm_is_landing' ) && clean_crm_is_landing(),
				'banner'   => (bool) $o['banner'],
				'privacy'  => $o['privacy'] ? $o['privacy'] : get_privacy_policy_url(),
				'ga4'      => $o['ga4'],
				'gtm'      => $o['gtm'],
				'meta'     => $o['meta'],
				'tiktok'   => $o['tiktok'],
				'linkedin' => $o['linkedin'],
			),
			JSON_HEX_TAG | JSON_HEX_AMP
		) . ';',
		'before'
	);
}

function clean_crm_assets() {
	if ( ! wp_script_is( 'clean-crm', 'registered' ) ) {
		clean_crm_register_assets();
	}
	wp_enqueue_style( 'clean-crm' );
	wp_enqueue_script( 'clean-crm' );
}

function clean_crm_maybe_assets() {
	if ( clean_crm_opt( 'track' ) || clean_crm_opt( 'banner' ) || ( function_exists( 'clean_crm_is_landing' ) && clean_crm_is_landing() ) ) {
		clean_crm_assets();
	}
}

/** Meetcodes uit een webadres. */
function clean_crm_utm( $url ) {
	$q   = array();
	$out = array();
	parse_str( (string) wp_parse_url( (string) $url, PHP_URL_QUERY ), $q );
	foreach ( array( 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid' ) as $k ) {
		if ( ! empty( $q[ $k ] ) && is_string( $q[ $k ] ) ) {
			$out[ $k ] = clean_crm_line( $q[ $k ], 280 );
		}
	}
	return $out;
}

/**
 * Herkomst van een aanvraag. De cookie bestaat alleen als de bezoeker toestemming gaf.
 * Zonder toestemming gebruiken wij uitsluitend de meetcodes in het adres van de pagina zelf.
 */
function clean_crm_tracking( $page ) {
	$ref  = $page ? $page : ( wp_get_raw_referer() ? wp_get_raw_referer() : '' );
	$home = wp_parse_url( home_url(), PHP_URL_HOST );
	$page = wp_parse_url( $ref, PHP_URL_HOST ) === $home ? esc_url_raw( $ref ) : '';
	$t    = array( 'consent' => false, 'page' => mb_substr( strtok( $page, '?' ) ?: '', 0, 900 ) ) + clean_crm_utm( $page );
	$c    = isset( $_COOKIE[ CLEAN_CRM_COOKIE ] ) ? json_decode( wp_unslash( $_COOKIE[ CLEAN_CRM_COOKIE ] ), true ) : null; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	if ( ! is_array( $c ) || empty( $c['ok'] ) ) {
		return $t;
	}
	foreach ( array( 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid', 'referrer', 'landing' ) as $k ) {
		if ( empty( $t[ $k ] ) && ! empty( $c[ $k ] ) && is_string( $c[ $k ] ) ) {
			$t[ $k ] = clean_crm_line( $c[ $k ], 280 );
		}
	}
	$t['consent'] = true;
	if ( ! empty( $c['eid'] ) && is_string( $c['eid'] ) ) {
		$t['event_id'] = preg_replace( '/[^\w-]/', '', substr( $c['eid'], 0, 60 ) );
	}
	foreach ( array( 'fbp' => '_fbp', 'fbc' => '_fbc' ) as $k => $n ) {
		if ( ! empty( $_COOKIE[ $n ] ) ) {
			$t[ $k ] = clean_crm_line( wp_unslash( $_COOKIE[ $n ] ), 190 ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
		}
	}
	$t['ua'] = isset( $_SERVER['HTTP_USER_AGENT'] ) ? clean_crm_line( wp_unslash( $_SERVER['HTTP_USER_AGENT'] ), 480 ) : '';
	$t['ip'] = isset( $_SERVER['REMOTE_ADDR'] ) ? clean_crm_line( wp_unslash( $_SERVER['REMOTE_ADDR'] ), 60 ) : '';
	return $t;
}

function clean_crm_event( $type, $t, $visitor = null ) {
	if ( ! clean_crm_opt( 'track' ) || ! clean_crm_ready() ) {
		return;
	}
	$ok = ! empty( $t['consent'] );
	clean_crm_call(
		'POST',
		'/website/events',
		array(
			'type'     => $type,
			'page'     => isset( $t['page'] ) ? $t['page'] : null,
			'visitor'  => $ok ? $visitor : null,
			'consent'  => $ok,
			'tracking' => (object) array_intersect_key( $t, array_flip( array( 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content' ) ) ),
		),
		false
	);
}

function clean_crm_event_route() {
	register_rest_route(
		'clean-crm/v1',
		'/event',
		array(
			'methods'             => 'POST',
			'permission_callback' => '__return_true',
			'callback'            => function ( WP_REST_Request $r ) {
				$type = (string) $r->get_param( 'type' );
				$page = (string) $r->get_param( 'page' );
				$ua   = isset( $_SERVER['HTTP_USER_AGENT'] ) ? sanitize_text_field( wp_unslash( $_SERVER['HTTP_USER_AGENT'] ) ) : '';
				// Alleen metingen van pagina's op deze website, en geen robots of eigen beheerders.
				if ( ! in_array( $type, array( 'BEZOEK', 'BELLEN', 'WHATSAPP' ), true ) || wp_parse_url( $page, PHP_URL_HOST ) !== wp_parse_url( home_url(), PHP_URL_HOST ) || preg_match( '/bot|crawl|spider|slurp|lighthouse|headless/i', $ua ) ) {
					return new WP_REST_Response( null, 204 );
				}
				$k = 'clean_ev_' . substr( hash_hmac( 'sha256', ( isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '' ) . gmdate( 'YmdHi' ), wp_salt() ), 0, 20 );
				$n = (int) get_transient( $k );
				if ( $n < 30 ) {
					set_transient( $k, $n + 1, 60 );
					clean_crm_event( $type, clean_crm_tracking( $page ), clean_crm_line( $r->get_param( 'visitor' ), 60 ) );
				}
				return new WP_REST_Response( null, 204 );
			},
		)
	);
}

/** Welke cookiemelding gebruikt deze website? */
function clean_crm_consent_tool() {
	if ( defined( 'cmplz_version' ) ) {
		return 'Complianz';
	}
	if ( defined( 'CLI_VERSION' ) || defined( 'CKY_VERSION' ) ) {
		return 'CookieYes';
	}
	if ( class_exists( 'Cookiebot_WP' ) || defined( 'CYBOT_COOKIEBOT_VERSION' ) ) {
		return 'Cookiebot';
	}
	if ( function_exists( 'wp_has_consent' ) ) {
		return 'WP Consent API';
	}
	return clean_crm_opt( 'banner' ) ? 'CLEAN CRM Connect' : null;
}
