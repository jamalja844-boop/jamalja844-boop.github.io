<?php
defined( 'ABSPATH' ) || exit;

add_filter( 'cron_schedules', 'clean_crm_schedule' );
add_action( 'clean_crm_retry', 'clean_crm_retry' );

function clean_crm_schedule( $s ) {
	$s['clean_crm_ten'] = array(
		'interval' => 600,
		'display'  => 'Elke tien minuten',
	);
	return $s;
}

/** De API-sleutel mag ook in wp-config.php staan: define( 'CLEAN_CRM_API_KEY', '…' ); */
function clean_crm_key() {
	return defined( 'CLEAN_CRM_API_KEY' ) ? (string) CLEAN_CRM_API_KEY : (string) get_option( 'clean_crm_key', '' );
}

function clean_crm_ready() {
	return clean_crm_opt( 'url' ) && clean_crm_key();
}

/** Alleen https, behalve voor een testwebsite op de eigen computer. */
function clean_crm_valid_url( $url ) {
	$p = wp_parse_url( $url );
	if ( empty( $p['host'] ) || empty( $p['scheme'] ) ) {
		return false;
	}
	return 'https' === $p['scheme'] || ( 'http' === $p['scheme'] && in_array( $p['host'], array( 'localhost', '127.0.0.1' ), true ) );
}

/**
 * Roept het CRM aan.
 *
 * @return array|WP_Error Antwoord als array. De foutcode is 'tijdelijk' als opnieuw proberen zin heeft.
 */
function clean_crm_call( $method, $path, $body = null, $blocking = true ) {
	if ( ! clean_crm_ready() ) {
		return new WP_Error( 'tijdelijk', 'De koppeling met het CRM is nog niet ingesteld' );
	}
	$r = wp_remote_request(
		untrailingslashit( clean_crm_opt( 'url' ) ) . '/api/v1' . $path,
		array(
			'method'      => $method,
			'timeout'     => $blocking ? 12 : 2,
			'blocking'    => $blocking,
			'redirection' => 0,
			'headers'     => array(
				'x-api-key'    => clean_crm_key(),
				'content-type' => 'application/json',
				'accept'       => 'application/json',
			),
			'body'        => null === $body ? null : wp_json_encode( $body ),
			'user-agent'  => 'CLEAN-CRM-Connect/' . CLEAN_CRM_VERSION,
		)
	);
	if ( is_wp_error( $r ) ) {
		return new WP_Error( 'tijdelijk', 'Het CRM is niet bereikbaar: ' . $r->get_error_message() );
	}
	if ( ! $blocking ) {
		return array();
	}
	$code = (int) wp_remote_retrieve_response_code( $r );
	$data = json_decode( wp_remote_retrieve_body( $r ), true );
	if ( $code >= 200 && $code < 300 && is_array( $data ) ) {
		return $data;
	}
	$msg = is_array( $data ) && ! empty( $data['error'] ) ? $data['error'] : 'Het CRM gaf code ' . $code;
	if ( 401 === $code || 403 === $code ) {
		$msg = 'De API-sleutel wordt niet geaccepteerd';
	}
	// Alleen een inhoudelijke fout (400, 422) wordt niet opnieuw geprobeerd.
	return new WP_Error( in_array( $code, array( 400, 422 ), true ) ? 'ongeldig' : 'tijdelijk', $msg );
}

/** Stuurt een aanvraag door. Lukt dat niet, dan blijft hij bewaard en gaat er een e-mail naar het bedrijf. */
function clean_crm_send( $path, $payload ) {
	if ( empty( $payload['submissionId'] ) ) {
		$payload['submissionId'] = wp_generate_uuid4();
	}
	$r = clean_crm_call( 'POST', $path, $payload );
	if ( ! is_wp_error( $r ) ) {
		return $r;
	}
	if ( 'tijdelijk' === $r->get_error_code() ) {
		clean_crm_enqueue( $path, $payload, $r->get_error_message() );
		clean_crm_mail( $payload, $r->get_error_message() );
		return array(
			'ok'     => true,
			'queued' => true,
		);
	}
	return $r;
}

function clean_crm_enqueue( $path, $payload, $error ) {
	global $wpdb;
	$now = current_time( 'mysql', true );
	$wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		clean_crm_table(),
		array(
			'created'  => $now,
			'next_try' => gmdate( 'Y-m-d H:i:s', time() + 300 ),
			'tries'    => 1,
			'path'     => $path,
			'payload'  => wp_json_encode( $payload ),
			'error'    => mb_substr( $error, 0, 300 ),
		)
	);
}

function clean_crm_mail( $p, $error ) {
	$to = clean_crm_opt( 'fallback' );
	if ( ! is_email( $to ) ) {
		return;
	}
	$lines = array( 'Deze aanvraag kon nog niet naar het CRM worden gestuurd. De website probeert het vanzelf opnieuw.', '' );
	foreach ( $p as $k => $v ) {
		if ( is_scalar( $v ) && '' !== (string) $v && 'submissionId' !== $k ) {
			$lines[] = ucfirst( $k ) . ': ' . $v;
		}
	}
	$lines[] = '';
	$lines[] = 'Reden: ' . $error;
	$name = ! empty( $p['bedrijfsnaam'] ) ? $p['bedrijfsnaam'] : ( ! empty( $p['naam'] ) ? $p['naam'] : 'onbekend' );
	wp_mail( $to, 'Aanvraag via de website van ' . str_replace( array( "\r", "\n" ), ' ', $name ), implode( "\n", $lines ) );
}

/** Probeert bewaarde aanvragen opnieuw. Het CRM herkent een aanvraag die al is aangekomen, dus er ontstaan geen dubbele. */
function clean_crm_retry( $all = false ) {
	global $wpdb;
	if ( ! clean_crm_ready() ) {
		return 0;
	}
	$t    = clean_crm_table();
	$rows = $all ? $wpdb->get_results( "SELECT * FROM $t ORDER BY id LIMIT 50" ) : $wpdb->get_results( $wpdb->prepare( "SELECT * FROM $t WHERE next_try <= %s ORDER BY id LIMIT 20", current_time( 'mysql', true ) ) ); // phpcs:ignore
	$sent = 0;
	foreach ( $rows as $row ) {
		$r = clean_crm_call( 'POST', $row->path, json_decode( $row->payload, true ) );
		if ( ! is_wp_error( $r ) ) {
			$wpdb->delete( $t, array( 'id' => $row->id ) ); // phpcs:ignore
			++$sent;
			continue;
		}
		$tries = (int) $row->tries + 1;
		$wpdb->update( // phpcs:ignore
			$t,
			array(
				'tries'    => $tries,
				'error'    => mb_substr( $r->get_error_message(), 0, 300 ),
				'next_try' => gmdate( 'Y-m-d H:i:s', time() + min( 21600, 300 * pow( 2, min( $tries, 7 ) ) ) ),
			),
			array( 'id' => $row->id )
		);
		if ( 'tijdelijk' === $r->get_error_code() ) {
			break;
		}
	}
	return $sent;
}

function clean_crm_waiting() {
	global $wpdb;
	return $wpdb->get_results( 'SELECT id, created, tries, error, payload FROM ' . clean_crm_table() . ' ORDER BY id DESC LIMIT 50' ); // phpcs:ignore
}
