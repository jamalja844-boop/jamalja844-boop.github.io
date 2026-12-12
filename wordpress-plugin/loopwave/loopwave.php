<?php
/**
 * Plugin Name:       Loopwave
 * Description:       Loopwave-website voor 24/7 livestreams, gekoppeld aan je eigen Loopwave-server. Voegt de shortcodes [loopwave] en [loopwave_dashboard] toe.
 * Version:           1.1.0
 * Requires at least: 5.8
 * Requires PHP:      7.4
 * Author:            Jamalja844
 * License:           GPL-2.0-or-later
 * Text Domain:       loopwave
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'LOOPWAVE_VERSION', '1.1.0' );
define( 'LOOPWAVE_DIR', plugin_dir_path( __FILE__ ) );
define( 'LOOPWAVE_OPTION', 'loopwave_settings' );

/**
 * Settings with defaults.
 */
function loopwave_settings() {
	$defaults = array(
		'server_url'     => '',
		'landing_page'   => 0,
		'dashboard_page' => 0,
		'privacy_url'    => '',
		'terms_url'      => '',
	);
	return wp_parse_args( get_option( LOOPWAVE_OPTION, array() ), $defaults );
}

/**
 * On activation: create the two pages if they do not exist yet.
 */
function loopwave_activate() {
	$s = loopwave_settings();

	// Reuse pages left from an earlier install instead of making duplicates.
	foreach ( array( 'landing_page' => array( 'loopwave', 'loopwave' ), 'dashboard_page' => array( 'loopwave-dashboard', 'loopwave_dashboard' ) ) as $key => $page ) {
		if ( $s[ $key ] && get_post( $s[ $key ] ) ) {
			continue;
		}
		$old = get_page_by_path( $page[0] );
		if ( $old && 'trash' !== $old->post_status && has_shortcode( $old->post_content, $page[1] ) ) {
			$s[ $key ] = $old->ID;
		}
	}

	if ( ! $s['landing_page'] || ! get_post( $s['landing_page'] ) ) {
		$s['landing_page'] = wp_insert_post(
			array(
				'post_title'   => 'Loopwave',
				'post_name'    => 'loopwave',
				'post_content' => '[loopwave]',
				'post_status'  => 'publish',
				'post_type'    => 'page',
			)
		);
	}
	if ( ! $s['dashboard_page'] || ! get_post( $s['dashboard_page'] ) ) {
		$s['dashboard_page'] = wp_insert_post(
			array(
				'post_title'   => 'Loopwave Dashboard',
				'post_name'    => 'loopwave-dashboard',
				'post_content' => '[loopwave_dashboard]',
				'post_status'  => 'publish',
				'post_type'    => 'page',
			)
		);
	}
	update_option( LOOPWAVE_OPTION, $s );
}
register_activation_hook( __FILE__, 'loopwave_activate' );

/**
 * URL of the page holding a shortcode: the saved page, or else the first page that contains it.
 */
function loopwave_page_url( $which ) {
	$s       = loopwave_settings();
	$id      = 'dashboard' === $which ? $s['dashboard_page'] : $s['landing_page'];
	$code    = 'dashboard' === $which ? '[loopwave_dashboard' : '[loopwave]';
	if ( $id && 'publish' === get_post_status( $id ) ) {
		return get_permalink( $id );
	}
	$found = get_posts(
		array(
			'post_type'      => 'page',
			'post_status'    => 'publish',
			's'              => $code,
			'posts_per_page' => 1,
			'fields'         => 'ids',
		)
	);
	return $found ? get_permalink( $found[0] ) : home_url( '/' );
}

/**
 * Dashboard address on the Loopwave server, or '' when no server is set.
 */
function loopwave_app_url() {
	$s = loopwave_settings();
	return $s['server_url'] ? untrailingslashit( $s['server_url'] ) . '/app.html' : '';
}

/**
 * Build the full HTML document for the landing page.
 */
function loopwave_render() {
	$file = LOOPWAVE_DIR . 'templates/landing.html';
	if ( ! is_readable( $file ) ) {
		return '';
	}
	$html = file_get_contents( $file ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents
	$s    = loopwave_settings();

	$dashboard = loopwave_app_url() ? loopwave_app_url() : loopwave_page_url( 'dashboard' );
	$landing   = loopwave_page_url( 'landing' );
	$privacy   = $s['privacy_url'] ? $s['privacy_url'] : ( function_exists( 'get_privacy_policy_url' ) && get_privacy_policy_url() ? get_privacy_policy_url() : home_url( '/' ) );
	$terms     = $s['terms_url'] ? $s['terms_url'] : home_url( '/' );

	$html = str_replace(
		array(
			'href="app.html?mode=register"',
			'href="app.html"',
			'href="stream.html"',
			'href="privacy.html"',
			'href="terms.html"',
		),
		array(
			'href="' . esc_url( add_query_arg( 'mode', 'register', $dashboard ) ) . '"',
			'href="' . esc_url( $dashboard ) . '"',
			'href="' . esc_url( $landing ) . '"',
			'href="' . esc_url( $privacy ) . '"',
			'href="' . esc_url( $terms ) . '"',
		),
		$html
	);
	return $html;
}

/**
 * Pages with a Loopwave shortcode are shown full screen, without the theme around them.
 */
function loopwave_template_redirect() {
	if ( ! is_singular() ) {
		return;
	}
	$post = get_post();
	if ( ! $post ) {
		return;
	}
	$which = '';
	if ( has_shortcode( $post->post_content, 'loopwave_dashboard' ) ) {
		$which = 'dashboard';
	} elseif ( has_shortcode( $post->post_content, 'loopwave' ) ) {
		$which = 'landing';
	}
	if ( ! $which || post_password_required( $post ) ) {
		return;
	}
	if ( 'dashboard' === $which ) {
		// The dashboard runs on the Loopwave server: send visitors there.
		$app = loopwave_app_url();
		if ( $app ) {
			if ( isset( $_GET['mode'] ) && 'register' === $_GET['mode'] ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
				$app = add_query_arg( 'mode', 'register', $app );
			}
			wp_redirect( $app ); // phpcs:ignore WordPress.Security.SafeRedirect.wp_redirect_wp_redirect -- admin-configured external server.
			exit;
		}
		return; // No server yet: the theme shows the shortcode's message.
	}
	$html = loopwave_render();
	if ( '' === $html ) {
		return;
	}
	status_header( 200 );
	nocache_headers();
	header( 'Content-Type: text/html; charset=UTF-8' );
	echo $html; // phpcs:ignore WordPress.Security.EscapingOutput.OutputNotEscaped -- static template shipped with the plugin; dynamic parts escaped above.
	exit;
}
add_action( 'template_redirect', 'loopwave_template_redirect' );

/**
 * Shortcodes. Normally the page is taken over by loopwave_template_redirect;
 * if a shortcode is used somewhere else (a widget, a post list), show a link instead.
 */
function loopwave_shortcode_landing() {
	return '<p><a href="' . esc_url( loopwave_page_url( 'landing' ) ) . '">Bekijk Loopwave</a></p>';
}
function loopwave_shortcode_dashboard() {
	$app = loopwave_app_url();
	if ( ! $app ) {
		return '<p>Het Loopwave-dashboard is nog niet ingesteld. Kom later terug.</p>';
	}
	return '<p><a href="' . esc_url( $app ) . '">Inloggen bij Loopwave</a></p>';
}
add_shortcode( 'loopwave', 'loopwave_shortcode_landing' );
add_shortcode( 'loopwave_dashboard', 'loopwave_shortcode_dashboard' );

/**
 * Settings page: Instellingen → Loopwave.
 */
function loopwave_sanitize( $in ) {
	$out = loopwave_settings();
	unset( $out['client_id'] ); // Setting from 1.0.0; Google is now set up on the server.
	$url = isset( $in['server_url'] ) ? trim( (string) $in['server_url'] ) : '';
	if ( '' === $url ) {
		$out['server_url'] = '';
	} elseif ( preg_match( '#^https?://[^/\s]+/?$#i', $url ) ) {
		$out['server_url'] = untrailingslashit( esc_url_raw( $url ) );
	} else {
		add_settings_error( LOOPWAVE_OPTION, 'server_url', 'Vul alleen het adres van je Loopwave-server in, zoals https://stream.jouwdomein.nl. De vorige waarde is bewaard.' );
	}
	$out['landing_page']   = isset( $in['landing_page'] ) ? absint( $in['landing_page'] ) : 0;
	$out['dashboard_page'] = isset( $in['dashboard_page'] ) ? absint( $in['dashboard_page'] ) : 0;
	$out['privacy_url']    = isset( $in['privacy_url'] ) ? esc_url_raw( $in['privacy_url'] ) : '';
	$out['terms_url']      = isset( $in['terms_url'] ) ? esc_url_raw( $in['terms_url'] ) : '';
	return $out;
}

function loopwave_admin_init() {
	register_setting( 'loopwave', LOOPWAVE_OPTION, array( 'sanitize_callback' => 'loopwave_sanitize' ) );
}
add_action( 'admin_init', 'loopwave_admin_init' );

function loopwave_admin_menu() {
	add_options_page( 'Loopwave', 'Loopwave', 'manage_options', 'loopwave', 'loopwave_settings_page' );
}
add_action( 'admin_menu', 'loopwave_admin_menu' );

function loopwave_settings_page() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	$s = loopwave_settings();
	?>
	<div class="wrap">
		<h1>Loopwave</h1>
		<?php settings_errors( LOOPWAVE_OPTION ); ?>
		<p>
			Website: <a href="<?php echo esc_url( loopwave_page_url( 'landing' ) ); ?>" target="_blank"><?php echo esc_html( loopwave_page_url( 'landing' ) ); ?></a><br>
			Dashboard: <?php if ( loopwave_app_url() ) : ?><a href="<?php echo esc_url( loopwave_app_url() ); ?>" target="_blank"><?php echo esc_html( loopwave_app_url() ); ?></a><?php else : ?><em>vul eerst het server-adres in</em><?php endif; ?>
		</p>
		<form method="post" action="options.php">
			<?php settings_fields( 'loopwave' ); ?>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row"><label for="lw_server">Adres van je Loopwave-server</label></th>
					<td>
						<input type="url" id="lw_server" class="regular-text code" name="<?php echo esc_attr( LOOPWAVE_OPTION ); ?>[server_url]" value="<?php echo esc_attr( $s['server_url'] ); ?>" placeholder="https://stream.jouwdomein.nl">
						<p class="description">De server die echt streamt (zie de handleiding in de map <code>server</code>). Inloggen, uploaden en live gaan gebeuren daar. De knoppen op je website sturen bezoekers ernaartoe.</p>
					</td>
				</tr>
				<tr>
					<th scope="row"><label for="lw_landing">Pagina voor de website</label></th>
					<td><?php wp_dropdown_pages( array( 'name' => LOOPWAVE_OPTION . '[landing_page]', 'id' => 'lw_landing', 'selected' => (int) $s['landing_page'], 'show_option_none' => '— Kies een pagina —', 'option_none_value' => 0 ) ); ?>
						<p class="description">Deze pagina moet <code>[loopwave]</code> bevatten.</p></td>
				</tr>
				<tr>
					<th scope="row"><label for="lw_dash">Doorstuurpagina voor het dashboard</label></th>
					<td><?php wp_dropdown_pages( array( 'name' => LOOPWAVE_OPTION . '[dashboard_page]', 'id' => 'lw_dash', 'selected' => (int) $s['dashboard_page'], 'show_option_none' => '— Kies een pagina —', 'option_none_value' => 0 ) ); ?>
						<p class="description">Optioneel. Een pagina met <code>[loopwave_dashboard]</code> stuurt bezoekers door naar je server.</p></td>
				</tr>
				<tr>
					<th scope="row"><label for="lw_privacy">Link privacybeleid</label></th>
					<td><input type="url" id="lw_privacy" class="regular-text" name="<?php echo esc_attr( LOOPWAVE_OPTION ); ?>[privacy_url]" value="<?php echo esc_attr( $s['privacy_url'] ); ?>" placeholder="Leeg = privacypagina van WordPress"></td>
				</tr>
				<tr>
					<th scope="row"><label for="lw_terms">Link voorwaarden</label></th>
					<td><input type="url" id="lw_terms" class="regular-text" name="<?php echo esc_attr( LOOPWAVE_OPTION ); ?>[terms_url]" value="<?php echo esc_attr( $s['terms_url'] ); ?>" placeholder="Leeg = homepage"></td>
				</tr>
			</table>
			<?php submit_button( 'Opslaan' ); ?>
		</form>
	</div>
	<?php
}

/**
 * "Instellingen" link on the Plugins screen.
 */
function loopwave_action_links( $links ) {
	array_unshift( $links, '<a href="' . esc_url( admin_url( 'options-general.php?page=loopwave' ) ) . '">Instellingen</a>' );
	return $links;
}
add_filter( 'plugin_action_links_' . plugin_basename( __FILE__ ), 'loopwave_action_links' );
