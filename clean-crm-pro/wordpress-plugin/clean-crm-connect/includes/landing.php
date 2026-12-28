<?php
defined( 'ABSPATH' ) || exit;

add_action( 'rest_api_init', 'clean_crm_landing_routes' );
add_filter( 'template_include', 'clean_crm_template', 99 );
add_filter( 'body_class', 'clean_crm_body_class' );
add_action( 'wp_head', 'clean_crm_head', 1 );
add_filter( 'pre_get_document_title', 'clean_crm_title', 20 );
add_filter( 'wp_robots', 'clean_crm_robots', 20 );
add_filter( 'wp_sitemaps_posts_query_args', 'clean_crm_sitemap' );
add_filter( 'get_pages', 'clean_crm_hide_from_menu' );
add_filter( 'display_post_states', 'clean_crm_state', 10, 2 );

function clean_crm_landing_routes() {
	$can = function () {
		return current_user_can( 'publish_pages' ) && current_user_can( 'edit_others_pages' );
	};
	register_rest_route( 'clean-crm/v1', '/status', array( 'methods' => 'GET', 'permission_callback' => $can, 'callback' => 'clean_crm_status' ) );
	register_rest_route( 'clean-crm/v1', '/landing', array( 'methods' => 'POST', 'permission_callback' => $can, 'callback' => 'clean_crm_landing_save' ) );
	register_rest_route( 'clean-crm/v1', '/landing/hide', array( 'methods' => 'POST', 'permission_callback' => $can, 'callback' => 'clean_crm_landing_hide' ) );
}

function clean_crm_seo_tool() {
	if ( defined( 'RANK_MATH_VERSION' ) ) {
		return 'Rank Math';
	}
	return defined( 'WPSEO_VERSION' ) ? 'Yoast SEO' : null;
}

function clean_crm_status() {
	$o = clean_crm_opt();
	return array(
		'version'  => CLEAN_CRM_VERSION,
		'site'     => get_bloginfo( 'name' ),
		'crm'      => (bool) clean_crm_ready(),
		'seo'      => clean_crm_seo_tool(),
		'consent'  => clean_crm_consent_tool(),
		'waiting'  => count( clean_crm_waiting() ),
		'tracking' => array(
			'eigen'    => (bool) $o['track'],
			'ga4'      => (bool) $o['ga4'],
			'gtm'      => (bool) $o['gtm'],
			'meta'     => (bool) $o['meta'],
			'tiktok'   => (bool) $o['tiktok'],
			'linkedin' => (bool) $o['linkedin'],
		),
	);
}

/** Alleen opmaak die landingspagina's nodig hebben: geen scripts en geen formulieren van buiten. */
function clean_crm_allowed_html() {
	$g   = array( 'class' => true, 'id' => true, 'aria-hidden' => true, 'aria-label' => true );
	$svg = array( 'viewbox' => true, 'width' => true, 'height' => true, 'fill' => true, 'stroke' => true, 'stroke-width' => true, 'stroke-linecap' => true, 'stroke-linejoin' => true, 'd' => true, 'aria-hidden' => true );
	$out = array( 'div' => $g + array( 'style' => true ), 'a' => $g + array( 'href' => true, 'rel' => true, 'data-clean' => true ), 'img' => $g + array( 'src' => true, 'alt' => true, 'loading' => true, 'fetchpriority' => true, 'width' => true, 'height' => true, 'srcset' => true, 'sizes' => true ), 'svg' => $svg, 'path' => $svg );
	foreach ( array( 'section', 'h1', 'h2', 'h3', 'p', 'ul', 'ol', 'li', 'span', 'figure', 'figcaption', 'blockquote', 'b', 'details', 'summary', 'br' ) as $t ) {
		$out[ $t ] = $g;
	}
	return $out;
}

function clean_crm_landing_save( WP_REST_Request $r ) {
	$crm  = preg_replace( '/[^\w-]/', '', (string) $r['crm'] );
	$slug = sanitize_title( (string) $r['slug'] );
	if ( ! $crm || ! $slug || ! $r['title'] || ! $r['html'] ) {
		return new WP_Error( 'clean_invoer', 'De pagina is niet volledig', array( 'status' => 400 ) );
	}
	$found = get_posts( array( 'post_type' => 'page', 'post_status' => 'any', 'meta_key' => '_clean_crm_id', 'meta_value' => $crm, 'numberposts' => 1, 'fields' => 'ids' ) ); // phpcs:ignore WordPress.DB.SlowDBQuery
	$id    = $found ? (int) $found[0] : 0;
	$other = get_page_by_path( $slug );
	if ( $other && (int) $other->ID !== $id ) {
		return new WP_Error( 'clean_bezet', 'Op uw website bestaat al een pagina met het adres /' . $slug . '/. Kies een ander webadres.', array( 'status' => 409 ) );
	}
	$html = wp_kses( (string) $r['html'], clean_crm_allowed_html() );
	$save = array(
		'post_type'      => 'page',
		'post_status'    => 'publish',
		'post_title'     => sanitize_text_field( $r['title'] ),
		'post_name'      => $slug,
		'post_content'   => "<!-- wp:html -->\n" . $html . "\n<!-- /wp:html -->",
		'comment_status' => 'closed',
		'ping_status'    => 'closed',
	);
	if ( $id ) {
		$save['ID'] = $id;
	}
	// De inhoud is hierboven al gecontroleerd met een eigen, strengere lijst; de standaardlijst kent geen SVG-iconen.
	$kses = has_filter( 'content_save_pre', 'wp_filter_post_kses' );
	if ( false !== $kses ) {
		remove_filter( 'content_save_pre', 'wp_filter_post_kses', $kses );
	}
	$res = $id ? wp_update_post( wp_slash( $save ), true ) : wp_insert_post( wp_slash( $save ), true );
	if ( false !== $kses ) {
		add_filter( 'content_save_pre', 'wp_filter_post_kses', $kses );
	}
	if ( is_wp_error( $res ) ) {
		return new WP_Error( 'clean_opslaan', $res->get_error_message(), array( 'status' => 500 ) );
	}
	$id  = (int) $res;
	$seo = (array) $r['seo'];
	$t   = sanitize_text_field( isset( $seo['title'] ) ? $seo['title'] : '' );
	$d   = sanitize_text_field( isset( $seo['description'] ) ? $seo['description'] : '' );
	$ix  = ! empty( $seo['index'] );
	update_post_meta( $id, '_clean_crm_id', $crm );
	update_post_meta( $id, '_clean_css', wp_strip_all_tags( (string) $r['css'] ) );
	update_post_meta( $id, '_clean_jsonld', wp_slash( wp_json_encode( $r['jsonld'], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ) ) );
	update_post_meta( $id, '_clean_seo', array( 'title' => $t, 'description' => $d, 'index' => $ix ) );
	if ( 'Rank Math' === clean_crm_seo_tool() ) {
		update_post_meta( $id, 'rank_math_title', $t );
		update_post_meta( $id, 'rank_math_description', $d );
		update_post_meta( $id, 'rank_math_robots', array( $ix ? 'index' : 'noindex' ) );
	} elseif ( 'Yoast SEO' === clean_crm_seo_tool() ) {
		update_post_meta( $id, '_yoast_wpseo_title', $t );
		update_post_meta( $id, '_yoast_wpseo_metadesc', $d );
		update_post_meta( $id, '_yoast_wpseo_meta-robots-noindex', $ix ? '2' : '1' );
	}
	return array( 'id' => $id, 'url' => get_permalink( $id ) );
}

function clean_crm_landing_hide( WP_REST_Request $r ) {
	$id = (int) $r['id'];
	if ( ! $id || get_post_meta( $id, '_clean_crm_id', true ) !== (string) $r['crm'] ) {
		return new WP_Error( 'clean_onbekend', 'Deze pagina is niet door CLEAN gemaakt of bestaat niet meer', array( 'status' => 404 ) );
	}
	wp_update_post( array( 'ID' => $id, 'post_status' => 'draft' ) );
	return array( 'ok' => true );
}

function clean_crm_is_landing() {
	return is_page() && (bool) get_post_meta( get_queried_object_id(), '_clean_crm_id', true );
}

function clean_crm_template( $tpl ) {
	return clean_crm_is_landing() ? CLEAN_CRM_DIR . 'templates/landing.php' : $tpl;
}

function clean_crm_body_class( $c ) {
	if ( clean_crm_is_landing() ) {
		$c[] = 'clean-landing';
	}
	return $c;
}

function clean_crm_seo() {
	return clean_crm_is_landing() ? (array) get_post_meta( get_queried_object_id(), '_clean_seo', true ) : array();
}

function clean_crm_title( $t ) {
	$s = clean_crm_seo_tool() ? array() : clean_crm_seo();
	return ! empty( $s['title'] ) ? $s['title'] : $t;
}

function clean_crm_robots( $r ) {
	$s = clean_crm_seo();
	if ( $s && empty( $s['index'] ) ) {
		$r['noindex'] = true;
		$r['follow']  = true;
		unset( $r['max-image-preview'] );
	}
	return $r;
}

function clean_crm_head() {
	if ( ! clean_crm_is_landing() ) {
		return;
	}
	$id = get_queried_object_id();
	$s  = clean_crm_seo();
	if ( ! clean_crm_seo_tool() && ! empty( $s['description'] ) ) {
		echo '<meta name="description" content="' . esc_attr( $s['description'] ) . '">' . "\n";
	}
	echo '<style id="clean-landing">' . wp_strip_all_tags( get_post_meta( $id, '_clean_css', true ) ) . '</style>' . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput
	$j = get_post_meta( $id, '_clean_jsonld', true );
	if ( $j && null !== json_decode( $j ) ) {
		echo '<script type="application/ld+json">' . str_replace( '</', '<\/', $j ) . '</script>' . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput
	}
}

/** Pagina's die alleen voor advertenties zijn, horen niet in de sitemap. */
function clean_crm_sitemap( $a ) {
	$hide = array();
	foreach ( get_posts( array( 'post_type' => 'page', 'numberposts' => 300, 'fields' => 'ids', 'meta_key' => '_clean_crm_id' ) ) as $id ) { // phpcs:ignore WordPress.DB.SlowDBQuery
		$s = (array) get_post_meta( $id, '_clean_seo', true );
		if ( empty( $s['index'] ) ) {
			$hide[] = $id;
		}
	}
	if ( $hide ) {
		$a['post__not_in'] = array_merge( isset( $a['post__not_in'] ) ? $a['post__not_in'] : array(), $hide ); // phpcs:ignore WordPressVIPMinimum.Performance
	}
	return $a;
}

/** Sommige thema's zetten elke pagina vanzelf in het menu. Landingspagina's horen daar niet; een eigen menu-item blijft wel werken. */
function clean_crm_hide_from_menu( $pages ) {
	if ( is_admin() || ( defined( 'REST_REQUEST' ) && REST_REQUEST ) ) {
		return $pages;
	}
	return array_values( array_filter( (array) $pages, function ( $p ) { return ! is_object( $p ) || ! get_post_meta( $p->ID, '_clean_crm_id', true ); } ) );
}

function clean_crm_state( $st, $post ) {
	if ( get_post_meta( $post->ID, '_clean_crm_id', true ) ) {
		$st['clean'] = 'Beheerd in CLEAN CRM';
	}
	return $st;
}
