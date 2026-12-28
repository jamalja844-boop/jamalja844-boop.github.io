<?php
/** Landingspagina met de kop en voettekst van het eigen thema. */
defined( 'ABSPATH' ) || exit;

$clean_block = function_exists( 'wp_is_block_theme' ) && wp_is_block_theme();
$clean_html  = do_shortcode( do_blocks( get_post_field( 'post_content', get_queried_object_id(), 'raw' ) ) );
if ( $clean_block ) {
	ob_start();
	block_template_part( 'header' );
	$clean_head = ob_get_clean();
	ob_start();
	block_template_part( 'footer' );
	$clean_foot = ob_get_clean();
	?><!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head><meta charset="<?php bloginfo( 'charset' ); ?>"><meta name="viewport" content="width=device-width, initial-scale=1"><?php wp_head(); ?></head>
<body <?php body_class(); ?>>
	<?php wp_body_open(); ?>
<div class="wp-site-blocks"><header class="wp-block-template-part"><?php echo $clean_head; // phpcs:ignore WordPress.Security.EscapeOutput ?></header>
<main id="clean-main"><?php echo $clean_html; // phpcs:ignore WordPress.Security.EscapeOutput ?></main>
<footer class="wp-block-template-part"><?php echo $clean_foot; // phpcs:ignore WordPress.Security.EscapeOutput ?></footer></div>
	<?php wp_footer(); ?>
</body></html>
	<?php
	return;
}
get_header();
echo '<main id="clean-main">' . $clean_html . '</main>'; // phpcs:ignore WordPress.Security.EscapeOutput
get_footer();
