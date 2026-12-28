<?php
defined( 'ABSPATH' ) || exit;

add_action( 'admin_menu', 'clean_crm_menu' );
add_action( 'admin_post_clean_crm_save', 'clean_crm_save' );
add_action( 'admin_post_clean_crm_do', 'clean_crm_do' );
add_filter( 'plugin_action_links_' . plugin_basename( CLEAN_CRM_FILE ), 'clean_crm_links' );

function clean_crm_menu() {
	add_options_page( 'CLEAN CRM', 'CLEAN CRM', 'manage_options', 'clean-crm', 'clean_crm_page' );
}

function clean_crm_links( $l ) {
	array_unshift( $l, '<a href="' . esc_url( admin_url( 'options-general.php?page=clean-crm' ) ) . '">Instellingen</a>' );
	return $l;
}

function clean_crm_back( $msg, $type = 'success' ) {
	set_transient( 'clean_crm_msg_' . get_current_user_id(), array( $type, $msg ), 60 );
	wp_safe_redirect( admin_url( 'options-general.php?page=clean-crm' ) );
	exit;
}

function clean_crm_save() {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( 'U heeft geen toegang tot deze pagina.', 403 );
	}
	check_admin_referer( 'clean_crm_save' );
	$in  = wp_unslash( $_POST );
	$g   = function ( $k ) use ( $in ) {
		return isset( $in[ $k ] ) && is_scalar( $in[ $k ] ) ? trim( sanitize_text_field( (string) $in[ $k ] ) ) : '';
	};
	$url = untrailingslashit( esc_url_raw( $g( 'url' ) ) );
	if ( $url && ! clean_crm_valid_url( $url ) ) {
		clean_crm_back( 'Vul het adres van het CRM in met https://', 'error' );
	}
	$ids = array(
		'ga4'      => '/^G-[A-Z0-9]{4,20}$/',
		'gtm'      => '/^GTM-[A-Z0-9]{4,12}$/',
		'meta'     => '/^\d{8,20}$/',
		'tiktok'   => '/^[A-Z0-9]{12,30}$/',
		'linkedin' => '/^\d{3,12}$/',
	);
	$o   = clean_crm_opt();
	foreach ( $ids as $k => $re ) {
		$v = strtoupper( $g( $k ) );
		if ( '' !== $v && ! preg_match( $re, $v ) ) {
			clean_crm_back( 'De code voor ' . clean_crm_ids()[ $k ][0] . ' klopt niet. Voorbeeld: ' . clean_crm_ids()[ $k ][1], 'error' );
		}
		$o[ $k ] = $v;
	}
	$o['url']      = $url;
	$o['fallback'] = is_email( $g( 'fallback' ) ) ? $g( 'fallback' ) : '';
	$o['privacy']  = esc_url_raw( $g( 'privacy' ) );
	$o['track']    = ! empty( $in['track'] );
	$o['banner']   = ! empty( $in['banner'] );
	$o['portal']   = ! empty( $in['portal'] );
	$o['forms']    = array_values( array_filter( array_map( 'sanitize_text_field', isset( $in['forms'] ) ? (array) $in['forms'] : array() ), function ( $f ) { return (bool) preg_match( '/^(wpforms|fluent|cf7):\d+$/', $f ); } ) );
	update_option( 'clean_crm', $o );
	if ( $g( 'key' ) && ! defined( 'CLEAN_CRM_API_KEY' ) ) {
		update_option( 'clean_crm_key', $g( 'key' ), false );
	}
	if ( ! wp_next_scheduled( 'clean_crm_retry' ) ) {
		wp_schedule_event( time() + 300, 'clean_crm_ten', 'clean_crm_retry' );
	}
	if ( clean_crm_ready() ) {
		$r = clean_crm_call( 'GET', '/website/ping' );
		if ( is_wp_error( $r ) ) {
			clean_crm_back( 'Opgeslagen, maar de verbinding werkt nog niet: ' . $r->get_error_message(), 'error' );
		}
		clean_crm_back( 'Opgeslagen. De verbinding met ' . sanitize_text_field( $r['naam'] ) . ' werkt.' );
	}
	clean_crm_back( 'Opgeslagen. Vul het adres en de API-sleutel in om te verbinden.', 'warning' );
}

function clean_crm_do() {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( 'U heeft geen toegang tot deze pagina.', 403 );
	}
	check_admin_referer( 'clean_crm_do' );
	$do = isset( $_POST['do'] ) ? sanitize_key( $_POST['do'] ) : '';
	if ( 'retry' === $do ) {
		$n    = clean_crm_retry( true );
		$left = count( clean_crm_waiting() );
		clean_crm_back( $n . ' aanvragen verstuurd.' . ( $left ? ' ' . $left . ' wachten nog.' : '' ), $left ? 'warning' : 'success' );
	}
	if ( 'delete' === $do && ! empty( $_POST['id'] ) ) {
		global $wpdb;
		$wpdb->delete( clean_crm_table(), array( 'id' => (int) $_POST['id'] ) ); // phpcs:ignore
		clean_crm_back( 'De aanvraag is uit de wachtrij gehaald.' );
	}
	if ( 'forget' === $do ) {
		delete_option( 'clean_crm_key' );
		clean_crm_back( 'De API-sleutel is verwijderd.' );
	}
	if ( 'notes' === $do ) {
		delete_option( 'clean_crm_notes' );
		clean_crm_back( 'De meldingen zijn gewist.' );
	}
	clean_crm_back( 'Er is niets gewijzigd.', 'warning' );
}

function clean_crm_ids() {
	return array(
		'ga4'      => array( 'Google Analytics 4', 'G-ABC1234567' ),
		'gtm'      => array( 'Google Tag Manager', 'GTM-ABC1234' ),
		'meta'     => array( 'Meta-pixel', '1234567890123456' ),
		'tiktok'   => array( 'TikTok Pixel', 'C1ABCDEF2GHIJKL3MNOP' ),
		'linkedin' => array( 'LinkedIn Insight Tag', '1234567' ),
	);
}

function clean_crm_button( $do, $label, $id = 0, $class = 'button' ) {
	return '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" style="display:inline">' . wp_nonce_field( 'clean_crm_do', '_wpnonce', true, false ) . '<input type="hidden" name="action" value="clean_crm_do"><input type="hidden" name="do" value="' . esc_attr( $do ) . '"><input type="hidden" name="id" value="' . (int) $id . '"><button class="' . esc_attr( $class ) . '">' . esc_html( $label ) . '</button></form>';
}

function clean_crm_page() {
	$o     = clean_crm_opt();
	$msg   = get_transient( 'clean_crm_msg_' . get_current_user_id() );
	$names = array( 'naam' => 'naam', 'bedrijfsnaam' => 'bedrijf', 'email' => 'e-mail', 'telefoon' => 'telefoon', 'straat' => 'adres', 'plaats' => 'plaats', 'postcode' => 'postcode', 'provincie' => 'provincie', 'type' => 'soort klant', 'werkzaamheden' => 'dienst', 'oppervlakte' => 'oppervlakte', 'frequentie' => 'frequentie', 'startdatum' => 'startdatum', 'bericht' => 'bericht' );
	delete_transient( 'clean_crm_msg_' . get_current_user_id() );
	$text = function ( $k, $v, $type = 'text', $ph = '' ) {
		echo '<input class="regular-text" type="' . esc_attr( $type ) . '" id="cc-' . esc_attr( $k ) . '" name="' . esc_attr( $k ) . '" value="' . esc_attr( $v ) . '" placeholder="' . esc_attr( $ph ) . '" autocomplete="off">';
	};
	$tool  = clean_crm_consent_tool();
	$found = clean_crm_list_forms();
	$wait  = clean_crm_waiting();
	$notes = (array) get_option( 'clean_crm_notes', array() );
	?>
<div class="wrap">
	<h1>CLEAN CRM</h1>
	<?php if ( $msg ) : ?>
	<div class="notice notice-<?php echo esc_attr( $msg[0] ); ?> is-dismissible"><p><?php echo esc_html( $msg[1] ); ?></p></div>
	<?php endif; ?>
	<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
		<?php wp_nonce_field( 'clean_crm_save' ); ?>
		<input type="hidden" name="action" value="clean_crm_save">
		<h2>Verbinding</h2>
		<table class="form-table" role="presentation">
			<tr><th><label for="cc-url">Adres van het CRM</label></th><td><?php $text( 'url', $o['url'], 'url', 'https://crm.uwbedrijf.nl' ); ?></td></tr>
			<tr><th><label for="cc-key">API-sleutel</label></th><td>
			<?php if ( defined( 'CLEAN_CRM_API_KEY' ) ) : ?>
				<p>De sleutel staat in wp-config.php.</p>
			<?php else : ?>
				<?php $text( 'key', '', 'password', clean_crm_key() ? 'Er is een sleutel opgeslagen' : '' ); ?>
				<p class="description">Maak in het CRM bij Instellingen, API-sleutels een sleutel met alleen het recht “Website: aanvragen insturen”.<?php echo clean_crm_key() ? ' Laat leeg om de huidige te houden.' : ''; ?></p>
			<?php endif; ?></td></tr>
			<tr><th><label for="cc-fallback">E-mail bij storing</label></th><td><?php $text( 'fallback', $o['fallback'], 'email' ); ?><p class="description">Is het CRM even niet bereikbaar, dan gaat de aanvraag ook naar dit adres. De website probeert het daarna vanzelf opnieuw.</p></td></tr>
			<tr><th>Klantenportaal</th><td><label><input type="checkbox" name="portal" <?php checked( $o['portal'] ); ?>> Toegang tot het klantenportaal tonen waar <code>[clean_portaal]</code> staat</label></td></tr>
		</table>

		<h2>Formulieren op deze website</h2>
		<p>Kies welke formulieren naar het CRM gaan. De formulieren zelf en hun e-mails veranderen niet.</p>
		<?php if ( $found ) : ?>
		<table class="widefat striped" style="max-width:1000px"><thead><tr><th style="width:70px">Naar CRM</th><th>Formulier</th><th>Herkende gegevens</th></tr></thead><tbody>
			<?php foreach ( $found as $f ) : ?>
				<?php
				$ok   = array();
				$rest = array();
				foreach ( $f[3] as $l ) {
					$k = clean_crm_guess( $l );
					if ( $k && ! isset( $ok[ $k ] ) ) {
						$ok[ $k ] = $names[ $k ];
					} else {
						$rest[] = $l;
					}
				}
				$can = ( isset( $ok['naam'] ) || isset( $ok['bedrijfsnaam'] ) ) && ( isset( $ok['email'] ) || isset( $ok['telefoon'] ) );
				?>
			<tr><td><input type="checkbox" name="forms[]" value="<?php echo esc_attr( $f[0] ); ?>" aria-label="<?php echo esc_attr( $f[1] ); ?>" <?php checked( in_array( $f[0], $o['forms'], true ) ); disabled( ! $can ); ?>></td><td><strong><?php echo esc_html( $f[1] ); ?></strong><br><?php echo esc_html( $f[2] ); ?></td><td><?php echo esc_html( $can ? ucfirst( implode( ', ', $ok ) ) : 'Naam of contactgegevens ontbreken' ); ?><?php echo $can && $rest ? '<br><span class="description">In het bericht: ' . esc_html( implode( ', ', $rest ) ) . '</span>' : ''; ?></td></tr>
			<?php endforeach; ?>
		</tbody></table>
		<?php else : ?>
		<p><em>Er zijn geen formulieren van WPForms, Fluent Forms of Contact Form 7 gevonden.</em></p>
		<?php endif; ?>

		<h2>Metingen</h2>
		<table class="form-table" role="presentation">
			<tr><th>Resultaten meten</th><td><label><input type="checkbox" name="track" <?php checked( $o['track'] ); ?>> Bezoek van landingspagina's, telefoonklikken, WhatsApp-klikken en aanvragen tellen</label><p class="description">Zonder toestemming telt de website alleen aantallen. Er wordt dan niets op het apparaat van de bezoeker bewaard.</p></td></tr>
			<tr><th>Toestemming</th><td><p><?php echo $tool ? 'Deze website gebruikt ' . esc_html( $tool ) . '.' : 'Er is geen cookiemelding gevonden. Zonder melding blijven alle metingen anoniem.'; ?></p><label><input type="checkbox" name="banner" <?php checked( $o['banner'] ); ?>> Eenvoudige cookiemelding van deze plugin tonen als er geen andere is</label></td></tr>
			<tr><th><label for="cc-privacy">Privacyverklaring</label></th><td><?php $text( 'privacy', $o['privacy'], 'url', get_privacy_policy_url() ); ?></td></tr>
			<?php foreach ( clean_crm_ids() as $k => $x ) : ?>
			<tr><th><label for="cc-<?php echo esc_attr( $k ); ?>"><?php echo esc_html( $x[0] ); ?></label></th><td><?php $text( $k, $o[ $k ], 'text', $x[1] ); ?></td></tr>
			<?php endforeach; ?>
			<tr><th></th><td class="description">Laat een code leeg als een andere plugin hem al laadt. Deze codes laden pas nadat de bezoeker toestemming geeft.</td></tr>
		</table>
		<?php submit_button( 'Opslaan en verbinding testen' ); ?>
	</form>

	<h2>Wachtende aanvragen</h2>
	<?php if ( $wait ) : ?>
	<table class="widefat striped" style="max-width:1000px"><thead><tr><th>Ontvangen</th><th>Van</th><th>Reden</th><th></th></tr></thead><tbody>
		<?php foreach ( $wait as $x ) : ?>
			<?php $p = json_decode( $x->payload, true ); ?>
		<tr><td><?php echo esc_html( get_date_from_gmt( $x->created, 'd-m-Y H:i' ) ); ?></td><td><?php echo esc_html( trim( ( isset( $p['naam'] ) ? $p['naam'] : '' ) . ' ' . ( ! empty( $p['bedrijfsnaam'] ) ? '(' . $p['bedrijfsnaam'] . ')' : '' ) ) ); ?></td><td><?php echo esc_html( $x->error . ' (' . $x->tries . ' keer geprobeerd)' ); ?></td><td><?php echo clean_crm_button( 'delete', 'Weghalen', $x->id, 'button-link-delete button-link' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></td></tr>
		<?php endforeach; ?>
	</tbody></table>
	<p><?php echo clean_crm_button( 'retry', 'Nu opnieuw versturen' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></p>
	<?php else : ?>
	<p>Alle aanvragen zijn in het CRM aangekomen.</p>
	<?php endif; ?>
	<?php if ( array_filter( $notes ) ) : ?>
	<h2>Meldingen</h2>
	<ul class="ul-disc">
		<?php foreach ( array_filter( $notes ) as $n ) : ?>
		<li><?php echo esc_html( wp_date( 'd-m-Y H:i', $n[0] ) . ': ' . $n[1] ); ?></li>
		<?php endforeach; ?>
	</ul>
	<p><?php echo clean_crm_button( 'notes', 'Meldingen wissen' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></p>
	<?php endif; ?>

	<h2>Op een pagina plaatsen</h2>
	<table class="widefat striped" style="max-width:1000px"><tbody>
		<tr><td style="width:320px"><code>[clean_formulier dienst="Kantoorschoonmaak"]</code></td><td>Offerteformulier dat direct in het CRM komt</td></tr>
		<tr><td><code>[clean_afspraak]</code></td><td>Afspraak of terugbelverzoek aanvragen; komt als aanvraag in de agenda</td></tr>
		<tr><td><code>[clean_portaal]</code></td><td>Knop naar het klantenportaal</td></tr>
	</tbody></table>
	<?php if ( clean_crm_key() && ! defined( 'CLEAN_CRM_API_KEY' ) ) : ?>
	<p style="margin-top:24px"><?php echo clean_crm_button( 'forget', 'API-sleutel verwijderen', 0, 'button button-link-delete' ); // phpcs:ignore WordPress.Security.EscapeOutput ?></p>
	<?php endif; ?>
</div>
	<?php
}
