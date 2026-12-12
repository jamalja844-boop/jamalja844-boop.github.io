<?php
// Removes the plugin's settings. The two pages are kept, so nothing you edited is lost.
if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}
delete_option( 'loopwave_settings' );
