<?php
defined( 'ABSPATH' ) || exit;

add_shortcode( 'clean_formulier', 'clean_crm_quote_form' );
add_shortcode( 'clean_afspraak', 'clean_crm_appointment_form' );
add_shortcode( 'clean_portaal', 'clean_crm_portal_link' );
add_action( 'rest_api_init', 'clean_crm_form_routes' );
add_action( 'admin_post_clean_crm_form', 'clean_crm_form_post' );
add_action( 'admin_post_nopriv_clean_crm_form', 'clean_crm_form_post' );

// Bestaande formulieren op de website. Ze blijven precies zo werken; een kopie gaat naar het CRM.
add_action( 'wpforms_process_complete', 'clean_crm_from_wpforms', 20, 4 );
add_action( 'fluentform/submission_inserted', 'clean_crm_from_fluent', 20, 3 );
add_action( 'wpcf7_mail_sent', 'clean_crm_from_cf7', 20 );

function clean_crm_form_routes() {
	register_rest_route(
		'clean-crm/v1',
		'/form',
		array(
			'methods'             => 'POST',
			'callback'            => function ( WP_REST_Request $r ) {
				$out = clean_crm_handle( (array) $r->get_params() );
				return is_wp_error( $out ) ? new WP_REST_Response( array( 'error' => $out->get_error_message(), 'field' => $out->get_error_data() ), 400 ) : rest_ensure_response( $out );
			},
			'permission_callback' => '__return_true',
		)
	);
}

/** Zonder JavaScript: gewoon versturen en terug naar dezelfde pagina. */
function clean_crm_form_post() {
	$out  = clean_crm_handle( wp_unslash( $_POST ) ); // phpcs:ignore WordPress.Security.NonceVerification
	$back = wp_get_referer() ? wp_get_referer() : home_url( '/' );
	$back = remove_query_arg( array( 'clean_ok', 'clean_fout' ), $back );
	$back = is_wp_error( $out ) ? add_query_arg( 'clean_fout', rawurlencode( $out->get_error_message() ), $back ) : add_query_arg( 'clean_ok', '1', $back );
	wp_safe_redirect( $back . '#offerte', 303 );
	exit;
}

function clean_crm_line( $v, $max = 200 ) {
	return mb_substr( trim( sanitize_text_field( is_scalar( $v ) ? (string) $v : '' ) ), 0, $max );
}

/** Hoogstens zes inzendingen per tien minuten vanaf één adres. Het adres zelf wordt niet bewaard. */
function clean_crm_too_many() {
	$ip = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '';
	$k  = 'clean_crm_' . substr( hash_hmac( 'sha256', $ip . '|' . gmdate( 'Y-m-d' ), wp_salt() ), 0, 24 );
	$n  = (int) get_transient( $k );
	if ( $n >= 6 ) {
		return true;
	}
	set_transient( $k, $n + 1, 600 );
	return false;
}

function clean_crm_handle( $in ) {
	$soort = isset( $in['clean_soort'] ) && 'afspraak' === $in['clean_soort'] ? 'afspraak' : 'offerte';
	// Onzichtbaar veld: alleen robots vullen dit in. Zij krijgen een gewoon antwoord.
	if ( ! empty( $in['clean_website'] ) ) {
		return array( 'ok' => true );
	}
	$g = function ( $k, $max = 200 ) use ( $in ) {
		return clean_crm_line( isset( $in[ $k ] ) ? $in[ $k ] : '', $max );
	};
	$p = array(
		'naam'         => $g( 'naam' ),
		'bedrijfsnaam' => $g( 'bedrijfsnaam' ),
		'telefoon'     => $g( 'telefoon', 40 ),
		'email'        => $g( 'email' ),
		'plaats'       => $g( 'plaats', 120 ),
		'bericht'      => mb_substr( trim( sanitize_textarea_field( isset( $in['bericht'] ) && is_scalar( $in['bericht'] ) ? (string) $in['bericht'] : '' ) ), 0, 5000 ),
	);
	if ( '' === $p['naam'] ) {
		return new WP_Error( 'veld', 'Vul uw naam in', 'naam' );
	}
	if ( '' === $p['telefoon'] && '' === $p['email'] ) {
		return new WP_Error( 'veld', 'Vul een telefoonnummer of e-mailadres in', 'telefoon' );
	}
	if ( '' !== $p['telefoon'] && strlen( preg_replace( '/\D/', '', $p['telefoon'] ) ) < 8 ) {
		return new WP_Error( 'veld', 'Controleer uw telefoonnummer', 'telefoon' );
	}
	if ( '' !== $p['email'] && ! is_email( $p['email'] ) ) {
		return new WP_Error( 'veld', 'Controleer uw e-mailadres', 'email' );
	}
	// Binnen twee seconden na openen: vrijwel zeker een robot. Een mens kan gewoon nog een keer klikken, zodat er nooit een aanvraag verdwijnt.
	if ( isset( $in['clean_tijd'] ) && '' !== $in['clean_tijd'] && (int) $in['clean_tijd'] < 2 ) {
		return new WP_Error( 'snel', 'Klik nog een keer op versturen om uw aanvraag te bevestigen.' );
	}
	if ( clean_crm_too_many() ) {
		return new WP_Error( 'druk', 'U heeft al meerdere aanvragen verstuurd. Bel ons gerust als er haast bij is.' );
	}
	$p['tracking'] = clean_crm_tracking( $g( 'clean_pagina', 900 ) );
	if ( 'afspraak' === $soort ) {
		$p['datum'] = $g( 'datum', 10 );
		$p['tijd']  = $g( 'tijd', 5 );
		$p['soort'] = in_array( $g( 'soort' ), array( 'BEZICHTIGING', 'AFSPRAAK', 'TERUGBELLEN' ), true ) ? $g( 'soort' ) : 'BEZICHTIGING';
		if ( ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $p['datum'] ) || $p['datum'] < wp_date( 'Y-m-d' ) ) {
			return new WP_Error( 'veld', 'Kies een datum vanaf vandaag', 'datum' );
		}
		if ( ! preg_match( '/^\d{2}:\d{2}$/', $p['tijd'] ) ) {
			return new WP_Error( 'veld', 'Kies een tijd', 'tijd' );
		}
		$r = clean_crm_send( '/website/appointments', $p );
	} else {
		$p['werkzaamheden'] = $g( 'dienst', 120 );
		$r                  = clean_crm_send( '/website/leads', $p );
	}
	if ( is_wp_error( $r ) ) {
		return $r;
	}
	clean_crm_event( 'FORMULIER', $p['tracking'] );
	return array(
		'ok'  => true,
		'eid' => isset( $p['tracking']['event_id'] ) ? $p['tracking']['event_id'] : null,
	);
}

/* ---------- Formulieren van deze plugin ---------- */

function clean_crm_field( $name, $label, $type = 'text', $attr = '' ) {
	static $n = 0;
	$id = 'clean-' . $name . '-' . ( ++$n );
	return '<label for="' . esc_attr( $id ) . '">' . esc_html( $label ) . '<input id="' . esc_attr( $id ) . '" name="' . esc_attr( $name ) . '" type="' . esc_attr( $type ) . '" ' . $attr . '></label>';
}

function clean_crm_form_shell( $soort, $title, $intro, $fields, $button ) {
	clean_crm_assets();
	$err  = isset( $_GET['clean_fout'] ) ? clean_crm_line( wp_unslash( $_GET['clean_fout'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$done = '<div class="clp-done" tabindex="-1"><h2>Bedankt, uw aanvraag is binnen</h2><p>Wij nemen zo snel mogelijk contact met u op.</p></div>';
	if ( isset( $_GET['clean_ok'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
		return $done;
	}
	$privacy = clean_crm_opt( 'privacy' ) ? clean_crm_opt( 'privacy' ) : get_privacy_policy_url();
	$note    = 'Wij gebruiken uw gegevens alleen om contact op te nemen over uw aanvraag.' . ( $privacy ? ' <a href="' . esc_url( $privacy ) . '">Lees onze privacyverklaring</a>.' : '' );
	return '<h2>' . esc_html( $title ) . '</h2>' . ( $intro ? '<p class="clp-form__s">' . esc_html( $intro ) . '</p>' : '' ) .
		'<form class="clp-f clean-form" method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" data-rest="' . esc_url( rest_url( 'clean-crm/v1/form' ) ) . '">' .
		'<input type="hidden" name="action" value="clean_crm_form"><input type="hidden" name="clean_soort" value="' . esc_attr( $soort ) . '"><input type="hidden" name="clean_tijd" value=""><input type="hidden" name="clean_pagina" value="">' .
		'<div class="clp-hp" aria-hidden="true"><label>Laat dit veld leeg<input name="clean_website" tabindex="-1" autocomplete="off"></label></div>' .
		$fields .
		'<p class="clp-err" role="alert"' . ( $err ? '' : ' hidden' ) . '>' . esc_html( $err ) . '</p>' .
		'<button class="clp-btn clp-btn--p" type="submit">' . esc_html( $button ) . '</button><p class="clp-note">' . $note . '</p></form><template>' . $done . '</template>';
}

/** Losse formulieren buiten een landingspagina krijgen dezelfde vormgeving in een eigen kader. */
function clean_crm_wrap( $html ) {
	if ( function_exists( 'clean_crm_is_landing' ) && clean_crm_is_landing() ) {
		return $html;
	}
	return '<div class="clp clp-los"><div class="clp-form">' . $html . '</div></div>';
}

function clean_crm_quote_form( $a ) {
	$a = shortcode_atts(
		array(
			'dienst' => '',
			'pagina' => '',
			'plaats' => '',
			'titel'  => 'Offerte aanvragen',
			'intro'  => 'Vertel kort wat u nodig heeft. Wij nemen contact met u op.',
			'knop'   => 'Aanvraag versturen',
			'prive'  => '',
		),
		$a,
		'clean_formulier'
	);
	$f = '<input type="hidden" name="dienst" value="' . esc_attr( $a['dienst'] ) . '">' .
		'<div class="clp-2">' . clean_crm_field( 'naam', 'Naam', 'text', 'autocomplete="name" required maxlength="120"' ) . clean_crm_field( 'bedrijfsnaam', $a['prive'] ? 'Bedrijfsnaam (als u die heeft)' : 'Bedrijfsnaam', 'text', 'autocomplete="organization" maxlength="160"' ) . '</div>' .
		'<div class="clp-2">' . clean_crm_field( 'telefoon', 'Telefoonnummer', 'tel', 'autocomplete="tel" maxlength="40"' ) . clean_crm_field( 'email', 'E-mailadres', 'email', 'autocomplete="email" maxlength="160"' ) . '</div>' .
		clean_crm_field( 'plaats', 'Plaats of adres', 'text', 'maxlength="120" value="' . esc_attr( $a['plaats'] ) . '"' ) .
		'<label>Wat moet er gebeuren?<textarea name="bericht" rows="3" maxlength="5000"></textarea></label>';
	return clean_crm_wrap( clean_crm_form_shell( 'offerte', $a['titel'], $a['intro'], $f, $a['knop'] ) );
}

function clean_crm_appointment_form( $a ) {
	$a = shortcode_atts(
		array(
			'titel' => 'Afspraak aanvragen',
			'intro' => 'Kies een moment dat u past. De afspraak staat vast zodra wij hem bevestigen.',
		),
		$a,
		'clean_afspraak'
	);
	$f = '<label>Soort afspraak<select name="soort"><option value="BEZICHTIGING">Bezoek op locatie</option><option value="AFSPRAAK">Gesprek op kantoor</option><option value="TERUGBELLEN">Bel mij terug</option></select></label>' .
		'<div class="clp-2">' . clean_crm_field( 'datum', 'Datum', 'date', 'required min="' . esc_attr( wp_date( 'Y-m-d' ) ) . '"' ) . clean_crm_field( 'tijd', 'Tijd', 'time', 'required step="900"' ) . '</div>' .
		'<div class="clp-2">' . clean_crm_field( 'naam', 'Naam', 'text', 'autocomplete="name" required maxlength="120"' ) . clean_crm_field( 'bedrijfsnaam', 'Bedrijfsnaam', 'text', 'autocomplete="organization" maxlength="160"' ) . '</div>' .
		'<div class="clp-2">' . clean_crm_field( 'telefoon', 'Telefoonnummer', 'tel', 'autocomplete="tel" maxlength="40"' ) . clean_crm_field( 'email', 'E-mailadres', 'email', 'autocomplete="email" maxlength="160"' ) . '</div>' .
		clean_crm_field( 'plaats', 'Plaats of adres', 'text', 'maxlength="120"' ) .
		'<label>Bijzonderheden<textarea name="bericht" rows="3" maxlength="3000"></textarea></label>';
	return clean_crm_wrap( clean_crm_form_shell( 'afspraak', $a['titel'], $a['intro'], $f, 'Afspraak aanvragen' ) );
}

function clean_crm_portal_link( $a ) {
	$a = shortcode_atts( array( 'tekst' => 'Naar het klantenportaal' ), $a, 'clean_portaal' );
	if ( ! clean_crm_opt( 'url' ) || ! clean_crm_opt( 'portal' ) ) {
		return '';
	}
	clean_crm_assets();
	return '<span class="clp clp-los"><a class="clp-btn clp-btn--p" href="' . esc_url( untrailingslashit( clean_crm_opt( 'url' ) ) . '/portaal' ) . '" rel="noopener">' . esc_html( $a['tekst'] ) . '</a></span>';
}

/* ---------- Bestaande formulieren ---------- */

/** Herkent velden aan hun naam. De beheerder ziet het resultaat op de instellingenpagina voordat hij een formulier aanzet. */
function clean_crm_guess( $label ) {
	$l = strtolower( remove_accents( (string) $label ) );
	$m = array(
		'email'         => '/e-?mail/',
		'telefoon'      => '/telefoon|mobiel|\btel\b|phone/',
		'bedrijfsnaam'  => '/bedrijf|organisatie|company|naam vve/',
		'type'          => '/type aanvraag|type klant|soort klant/',
		'werkzaamheden' => '/werkzaamheden|dienst|soort schoonmaak|service/',
		'oppervlakte'   => '/oppervlak|m2|m²|vierkante/',
		'frequentie'    => '/frequentie|hoe vaak|frequency/',
		'startdatum'    => '/startdatum|gewenste datum|ingangsdatum/',
		'postcode'      => '/postcode|zip/',
		'plaats'        => '/plaats|woonplaats|\bstad\b|city/',
		'provincie'     => '/provincie/',
		'straat'        => '/adres|straat|address/',
		'bericht'       => '/bericht|opmerking|aanvullend|informatie|vraag|toelichting|message|wensen/',
		'naam'          => '/naam|name/',
	);
	foreach ( $m as $k => $re ) {
		if ( preg_match( $re, $l ) ) {
			return $k;
		}
	}
	return '';
}

/** @param array $pairs Lijst van [label, waarde]. Wat niet wordt herkend komt in het bericht, zodat er niets verloren gaat. */
function clean_crm_map( $pairs ) {
	$out  = array();
	$rest = array();
	foreach ( $pairs as $x ) {
		$v = trim( wp_strip_all_tags( is_array( $x[1] ) ? implode( ', ', array_filter( array_map( 'strval', array_filter( $x[1], 'is_scalar' ) ) ) ) : (string) $x[1] ) );
		if ( '' === $v ) {
			continue;
		}
		$k = clean_crm_guess( $x[0] );
		if ( $k && empty( $out[ $k ] ) ) {
			$out[ $k ] = mb_substr( $v, 0, 'bericht' === $k ? 6000 : 280 );
		} else {
			$rest[] = $x[0] . ': ' . $v;
		}
	}
	if ( $rest ) {
		$out['bericht'] = mb_substr( trim( ( isset( $out['bericht'] ) ? $out['bericht'] . "\n\n" : '' ) . implode( "\n", $rest ) ), 0, 7000 );
	}
	if ( ! empty( $out['email'] ) && ! is_email( $out['email'] ) ) {
		$out['bericht'] = trim( ( isset( $out['bericht'] ) ? $out['bericht'] . "\n" : '' ) . 'E-mail: ' . $out['email'] );
		unset( $out['email'] );
	}
	return $out;
}

function clean_crm_forward( $source, $form_id, $form_name, $pairs, $uid ) {
	if ( ! in_array( $source . ':' . $form_id, (array) clean_crm_opt( 'forms' ), true ) ) {
		return;
	}
	$p = clean_crm_map( $pairs );
	if ( ( empty( $p['naam'] ) && empty( $p['bedrijfsnaam'] ) ) || ( empty( $p['email'] ) && empty( $p['telefoon'] ) ) ) {
		clean_crm_note( 'Formulier “' . $form_name . '” is niet doorgestuurd: naam of contactgegevens ontbreken.' );
		return;
	}
	$p['tracking']         = clean_crm_tracking( '' );
	$p['tracking']['form'] = mb_substr( $form_name, 0, 200 );
	$p['submissionId']     = $uid;
	$r                     = clean_crm_send( '/website/leads', $p );
	if ( is_wp_error( $r ) ) {
		clean_crm_note( 'Formulier “' . $form_name . '”: ' . $r->get_error_message() );
		clean_crm_mail( $p, $r->get_error_message() );
	}
	clean_crm_event( 'FORMULIER', $p['tracking'] );
}

function clean_crm_note( $text ) {
	$l = (array) get_option( 'clean_crm_notes', array() );
	array_unshift( $l, array( time(), $text ) );
	update_option( 'clean_crm_notes', array_slice( $l, 0, 10 ), false );
}

function clean_crm_from_wpforms( $fields, $entry, $form, $entry_id ) {
	$pairs = array();
	foreach ( (array) $fields as $f ) {
		if ( isset( $f['name'], $f['value'] ) && ! in_array( isset( $f['type'] ) ? $f['type'] : '', array( 'password', 'captcha', 'file-upload', 'signature' ), true ) ) {
			$pairs[] = array( $f['name'], $f['value'] );
		}
	}
	$id = isset( $form['id'] ) ? (int) $form['id'] : 0;
	clean_crm_forward( 'wpforms', $id, isset( $form['settings']['form_title'] ) ? $form['settings']['form_title'] : 'WPForms ' . $id, $pairs, 'wpforms-' . $id . '-' . ( $entry_id ? $entry_id : wp_generate_uuid4() ) );
}

function clean_crm_from_fluent( $entry_id, $data, $form ) {
	$labels = clean_crm_fluent_labels( $form );
	$pairs  = array();
	foreach ( (array) $data as $k => $v ) {
		if ( 0 === strpos( $k, '_' ) || 0 === strpos( $k, 'g-' ) || 'password' === $k ) {
			continue;
		}
		$pairs[] = array( isset( $labels[ $k ] ) ? $labels[ $k ] : str_replace( array( '_', '-' ), ' ', $k ), $v );
	}
	clean_crm_forward( 'fluent', (int) $form->id, $form->title, $pairs, 'fluent-' . (int) $form->id . '-' . (int) $entry_id );
}

function clean_crm_fluent_labels( $form ) {
	$j   = isset( $form->form_fields ) ? json_decode( $form->form_fields, true ) : array();
	$out = array();
	$go  = function ( $l ) use ( &$go, &$out ) {
		foreach ( (array) $l as $f ) {
			if ( ! empty( $f['columns'] ) ) {
				foreach ( $f['columns'] as $c ) {
					$go( isset( $c['fields'] ) ? $c['fields'] : array() );
				}
			}
			if ( ! empty( $f['attributes']['name'] ) ) {
				$out[ $f['attributes']['name'] ] = ! empty( $f['settings']['label'] ) ? $f['settings']['label'] : ( ! empty( $f['settings']['admin_field_label'] ) ? $f['settings']['admin_field_label'] : str_replace( array( '_', '-' ), ' ', $f['attributes']['name'] ) );
			}
		}
	};
	$go( isset( $j['fields'] ) ? $j['fields'] : array() );
	return $out;
}

function clean_crm_from_cf7( $form ) {
	if ( ! class_exists( 'WPCF7_Submission' ) ) {
		return;
	}
	$s = WPCF7_Submission::get_instance();
	if ( ! $s ) {
		return;
	}
	$pairs = array();
	foreach ( (array) $s->get_posted_data() as $k => $v ) {
		if ( 0 !== strpos( $k, '_' ) ) {
			$pairs[] = array( str_replace( array( 'your-', '_', '-' ), array( '', ' ', ' ' ), $k ), $v );
		}
	}
	clean_crm_forward( 'cf7', (int) $form->id(), $form->title(), $pairs, 'cf7-' . (int) $form->id() . '-' . wp_generate_uuid4() );
}

/** Alle formulieren op deze website, met de velden die naar het CRM gaan. */
function clean_crm_list_forms() {
	global $wpdb;
	$out = array();
	if ( post_type_exists( 'wpforms' ) || function_exists( 'wpforms' ) ) {
		foreach ( get_posts( array( 'post_type' => 'wpforms', 'numberposts' => 100, 'post_status' => 'publish' ) ) as $p ) {
			$j = json_decode( $p->post_content, true );
			$l = array();
			foreach ( (array) ( isset( $j['fields'] ) ? $j['fields'] : array() ) as $f ) {
				if ( ! empty( $f['label'] ) ) {
					$l[] = $f['label'];
				}
			}
			$out[] = array( 'wpforms:' . $p->ID, $p->post_title, 'WPForms', $l );
		}
	}
	$t = $wpdb->prefix . 'fluentform_forms';
	if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $t ) ) === $t ) { // phpcs:ignore
		foreach ( $wpdb->get_results( "SELECT id, title, form_fields FROM $t WHERE status = 'published' LIMIT 100" ) as $f ) { // phpcs:ignore
			$out[] = array( 'fluent:' . $f->id, $f->title, 'Fluent Forms', array_values( clean_crm_fluent_labels( $f ) ) );
		}
	}
	if ( post_type_exists( 'wpcf7_contact_form' ) ) {
		foreach ( get_posts( array( 'post_type' => 'wpcf7_contact_form', 'numberposts' => 100 ) ) as $p ) {
			preg_match_all( '/\[(?:text|email|tel|textarea|select|date|number|checkbox|radio)\*?\s+([\w-]+)/', (string) get_post_meta( $p->ID, '_form', true ), $m );
			$out[] = array( 'cf7:' . $p->ID, $p->post_title, 'Contact Form 7', array_map( function ( $n ) { return str_replace( array( 'your-', '_', '-' ), array( '', ' ', ' ' ), $n ); }, $m[1] ) );
		}
	}
	return $out;
}
