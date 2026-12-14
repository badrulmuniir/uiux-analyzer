<?php
/** Adaptive Demo: load style.css (design system) on the front end and in the editor. */
add_action( 'wp_enqueue_scripts', function () {
	wp_enqueue_style( 'theme-design', get_stylesheet_uri(), array(), wp_get_theme()->get( 'Version' ) );
} );
add_action( 'after_setup_theme', function () {
	add_editor_style( 'style.css' );
} );
