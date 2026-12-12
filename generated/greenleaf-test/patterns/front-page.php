<?php
/**
 * Title: Front page
 * Slug: greenleaf-test/front-page
 * Inserter: no
 */
?>
<!-- wp:group {"className":"site-header","align":"wide","style":{"spacing":{"padding":{"top":"1rem","bottom":"1rem","left":"var:preset|spacing|40","right":"var:preset|spacing|40"}}},"layout":{"type":"flex","flexWrap":"nowrap","justifyContent":"space-between"}} -->
<div class="wp-block-group alignwide site-header" style="padding-top:1rem;padding-bottom:1rem;padding-left:var(--wp--preset--spacing--40);padding-right:var(--wp--preset--spacing--40)">
<!-- wp:paragraph {"fontSize":"medium","style":{"typography":{"fontWeight":"500"}}} -->
<p class="has-medium-font-size" style="font-weight:500"><a href="/">Green Leaf Cafe</a></p>
<!-- /wp:paragraph -->
<!-- wp:navigation {"fontSize":"small","overlayMenu":"mobile","layout":{"type":"flex","justifyContent":"right"}} -->
<!-- wp:navigation-link {"label":"Home","type":"custom","url":"index.html","kind":"custom","isTopLevelLink":true} /-->
<!-- wp:navigation-link {"label":"Menu","type":"custom","url":"menu/index.html","kind":"custom","isTopLevelLink":true} /-->
<!-- wp:navigation-link {"label":"Our Story","type":"custom","url":"about/index.html","kind":"custom","isTopLevelLink":true} /-->
<!-- /wp:navigation -->
</div>
<!-- /wp:group -->
<!-- wp:group {"tagName":"main","layout":{"type":"constrained"}} -->
<main class="wp-block-group">
<!-- wp:cover {"url":"<?php echo esc_url( get_theme_file_uri( 'assets/images/cafe-interior-scaled.jpg' ) ); ?>","dimRatio":60,"overlayColor":"contrast","isUserOverlayColor":true,"align":"full","style":{"spacing":{"padding":{"top":"var:preset|spacing|70","bottom":"var:preset|spacing|70","left":"var:preset|spacing|40","right":"var:preset|spacing|40"}}},"layout":{"type":"constrained"}} -->
<div class="wp-block-cover alignfull" style="padding-top:var(--wp--preset--spacing--70);padding-bottom:var(--wp--preset--spacing--70);padding-left:var(--wp--preset--spacing--40);padding-right:var(--wp--preset--spacing--40)"><span aria-hidden="true" class="wp-block-cover__background has-contrast-background-color has-background-dim-60 has-background-dim"></span><img class="wp-block-cover__image-background" alt="" src="<?php echo esc_url( get_theme_file_uri( 'assets/images/cafe-interior-scaled.jpg' ) ); ?>" data-object-fit="cover"/><div class="wp-block-cover__inner-container">
<!-- wp:heading {"textAlign":"center","level":1,"textColor":"base","fontSize":"xx-large"} -->
<h1 class="wp-block-heading has-text-align-center has-base-color has-text-color has-xx-large-font-size">Slow mornings, good coffee</h1>
<!-- /wp:heading -->
<!-- wp:paragraph {"align":"center","textColor":"base","fontSize":"large"} -->
<p class="has-text-align-center has-base-color has-text-color has-large-font-size">Roasted in-house every Tuesday. Served all day, every day, on the corner of Jalan Besar.</p>
<!-- /wp:paragraph -->
<!-- wp:buttons {"layout":{"type":"flex","justifyContent":"center"}} -->
<div class="wp-block-buttons">
<!-- wp:button {"backgroundColor":"primary","textColor":"base","style":{"border":{"radius":"8px"}},"url":"menu/index.html"} -->
<div class="wp-block-button"><a class="wp-block-button__link has-base-color has-primary-background-color has-text-color has-background wp-element-button" href="menu/index.html" style="border-radius:8px">See the menu</a></div>
<!-- /wp:button -->
<!-- wp:button {"className":"is-style-outline","textColor":"base","style":{"border":{"radius":"8px"}},"url":"#visit"} -->
<div class="wp-block-button is-style-outline"><a class="wp-block-button__link has-base-color has-text-color wp-element-button" href="#visit" style="border-radius:8px">Find us</a></div>
<!-- /wp:button -->
</div>
<!-- /wp:buttons -->
</div></div>
<!-- /wp:cover -->
<!-- wp:group {"tagName":"section","align":"wide","style":{"spacing":{"padding":{"top":"var:preset|spacing|60","bottom":"var:preset|spacing|60"}}},"layout":{"type":"constrained"}} -->
<section class="wp-block-group alignwide" style="padding-top:var(--wp--preset--spacing--60);padding-bottom:var(--wp--preset--spacing--60)">
<!-- wp:heading -->
<h2 class="wp-block-heading">What we serve</h2>
<!-- /wp:heading -->
<!-- wp:paragraph {"textColor":"secondary"} -->
<p class="has-secondary-color has-text-color">Everything on our counter is made the same morning it is sold. We work with three farms in Cameron Highlands, roast our own beans in small batches, and bake bread without shortcuts or preservatives of any kind.</p>
<!-- /wp:paragraph -->
<!-- wp:group {"align":"wide","layout":{"type":"grid","columnCount":3,"minimumColumnWidth":"16rem"}} -->
<div class="wp-block-group alignwide">
<!-- wp:group {"className":"adaptive-card","backgroundColor":"accent","style":{"border":{"radius":"12px"},"spacing":{"padding":{"top":"var:preset|spacing|30","bottom":"var:preset|spacing|30","left":"var:preset|spacing|30","right":"var:preset|spacing|30"}}},"layout":{"type":"constrained"}} -->
<div class="wp-block-group adaptive-card has-accent-background-color has-background" style="border-radius:12px;padding-top:var(--wp--preset--spacing--30);padding-bottom:var(--wp--preset--spacing--30);padding-left:var(--wp--preset--spacing--30);padding-right:var(--wp--preset--spacing--30)">
<!-- wp:image {"sizeSlug":"large","linkDestination":"none","style":{"border":{"radius":"12px"}}} -->
<figure class="wp-block-image size-large has-custom-border"><img src="<?php echo esc_url( get_theme_file_uri( 'assets/images/coffee-cup.jpg' ) ); ?>" alt="" style="border-radius:12px"/></figure>
<!-- /wp:image -->
<!-- wp:heading {"level":3,"fontSize":"large"} -->
<h3 class="wp-block-heading has-large-font-size">Single Origin Coffee</h3>
<!-- /wp:heading -->
<!-- wp:paragraph {"textColor":"secondary","fontSize":"small"} -->
<p class="has-secondary-color has-text-color has-small-font-size">Six rotating origins, ground to order. Filter, espresso, or cold brew steeped for eighteen hours.</p>
<!-- /wp:paragraph -->
</div>
<!-- /wp:group -->
<!-- wp:group {"className":"adaptive-card","backgroundColor":"accent","style":{"border":{"radius":"12px"},"spacing":{"padding":{"top":"var:preset|spacing|30","bottom":"var:preset|spacing|30","left":"var:preset|spacing|30","right":"var:preset|spacing|30"}}},"layout":{"type":"constrained"}} -->
<div class="wp-block-group adaptive-card has-accent-background-color has-background" style="border-radius:12px;padding-top:var(--wp--preset--spacing--30);padding-bottom:var(--wp--preset--spacing--30);padding-left:var(--wp--preset--spacing--30);padding-right:var(--wp--preset--spacing--30)">
<!-- wp:image {"sizeSlug":"large","linkDestination":"none","style":{"border":{"radius":"12px"}}} -->
<figure class="wp-block-image size-large has-custom-border"><img src="<?php echo esc_url( get_theme_file_uri( 'assets/images/sourdough.jpg' ) ); ?>" alt="" style="border-radius:12px"/></figure>
<!-- /wp:image -->
<!-- wp:heading {"level":3,"fontSize":"large"} -->
<h3 class="wp-block-heading has-large-font-size">Daily Sourdough</h3>
<!-- /wp:heading -->
<!-- wp:paragraph {"textColor":"secondary","fontSize":"small"} -->
<p class="has-secondary-color has-text-color has-small-font-size">A long cold ferment, baked at six each morning. Sold until it runs out, which is usually by two.</p>
<!-- /wp:paragraph -->
</div>
<!-- /wp:group -->
<!-- wp:group {"className":"adaptive-card","backgroundColor":"accent","style":{"border":{"radius":"12px"},"spacing":{"padding":{"top":"var:preset|spacing|30","bottom":"var:preset|spacing|30","left":"var:preset|spacing|30","right":"var:preset|spacing|30"}}},"layout":{"type":"constrained"}} -->
<div class="wp-block-group adaptive-card has-accent-background-color has-background" style="border-radius:12px;padding-top:var(--wp--preset--spacing--30);padding-bottom:var(--wp--preset--spacing--30);padding-left:var(--wp--preset--spacing--30);padding-right:var(--wp--preset--spacing--30)">
<!-- wp:image {"sizeSlug":"large","linkDestination":"none","style":{"border":{"radius":"12px"}}} -->
<figure class="wp-block-image size-large has-custom-border"><img src="<?php echo esc_url( get_theme_file_uri( 'assets/images/breakfast-plate.jpg' ) ); ?>" alt="" style="border-radius:12px"/></figure>
<!-- /wp:image -->
<!-- wp:heading {"level":3,"fontSize":"large"} -->
<h3 class="wp-block-heading has-large-font-size">All-Day Breakfast</h3>
<!-- /wp:heading -->
<!-- wp:paragraph {"textColor":"secondary","fontSize":"small"} -->
<p class="has-secondary-color has-text-color has-small-font-size">Eggs however you like them, on our own bread, with produce from the Tuesday market down the road.</p>
<!-- /wp:paragraph -->
</div>
<!-- /wp:group -->
</div>
<!-- /wp:group -->
</section>
<!-- /wp:group -->
<!-- wp:paragraph {"textColor":"secondary","fontSize":"small"} -->
<p class="has-secondary-color has-text-color has-small-font-size">Menu updated 3 March 2024. Prices include service charge.</p>
<!-- /wp:paragraph -->
<!-- wp:group {"className":"adaptive-callout","backgroundColor":"accent","borderColor":"primary","style":{"border":{"width":"1px","radius":"12px"},"spacing":{"padding":{"top":"var:preset|spacing|30","bottom":"var:preset|spacing|30","left":"var:preset|spacing|40","right":"var:preset|spacing|40"}}},"layout":{"type":"constrained"}} -->
<div class="wp-block-group adaptive-callout has-accent-background-color has-background has-border-color has-primary-border-color" style="border-radius:12px;border-width:1px;padding-top:var(--wp--preset--spacing--30);padding-bottom:var(--wp--preset--spacing--30);padding-left:var(--wp--preset--spacing--40);padding-right:var(--wp--preset--spacing--40)">
<!-- wp:paragraph -->
<p>Students get 15% off before 11am — just show your card at the counter.</p>
<!-- /wp:paragraph -->
</div>
<!-- /wp:group -->
<!-- wp:group {"tagName":"section","align":"wide","style":{"spacing":{"padding":{"top":"var:preset|spacing|60","bottom":"var:preset|spacing|60"}}},"layout":{"type":"constrained"}} -->
<section class="wp-block-group alignwide" style="padding-top:var(--wp--preset--spacing--60);padding-bottom:var(--wp--preset--spacing--60)">
<!-- wp:heading -->
<h2 class="wp-block-heading">Book a table</h2>
<!-- /wp:heading -->
<!-- wp:html -->
<form class="adaptive-form" action="#" method="post">
<div style="margin-bottom:1.25rem"><label for="field-name" style="display:block;margin-bottom:0.375rem;font-weight:500">Your name</label><input id="field-name" name="name" type="text" style="display:block;width:100%;box-sizing:border-box;padding:0.75rem;font:inherit;color:var(--wp--preset--color--contrast);background:var(--wp--preset--color--base);border:1px solid var(--wp--preset--color--secondary);border-radius:8px"></div>
<div style="margin-bottom:1.25rem"><label for="field-email" style="display:block;margin-bottom:0.375rem;font-weight:500">Email address</label><input id="field-email" name="email" type="email" style="display:block;width:100%;box-sizing:border-box;padding:0.75rem;font:inherit;color:var(--wp--preset--color--contrast);background:var(--wp--preset--color--base);border:1px solid var(--wp--preset--color--secondary);border-radius:8px"></div>
<div style="margin-bottom:1.25rem"><label for="field-phone" style="display:block;margin-bottom:0.375rem;font-weight:500">Phone number</label><input id="field-phone" name="phone" type="tel" style="display:block;width:100%;box-sizing:border-box;padding:0.75rem;font:inherit;color:var(--wp--preset--color--contrast);background:var(--wp--preset--color--base);border:1px solid var(--wp--preset--color--secondary);border-radius:8px"></div>
<div style="margin-bottom:1.25rem"><label for="field-select" style="display:block;margin-bottom:0.375rem;font-weight:500">select</label><select id="field-select" name="select" style="display:block;width:100%;box-sizing:border-box;padding:0.75rem;font:inherit;color:var(--wp--preset--color--contrast);background:var(--wp--preset--color--base);border:1px solid var(--wp--preset--color--secondary);border-radius:8px"><option value="">Choose...</option><option value="How many people?">How many people?</option><option value="1-2">1-2</option><option value="3-4">3-4</option><option value="5 or more">5 or more</option></select></div>
<div style="margin-bottom:1.25rem"><label for="field-anything-we-should-know" style="display:block;margin-bottom:0.375rem;font-weight:500">Anything we should know?</label><textarea id="field-anything-we-should-know" name="anything_we_should_know" rows="4" style="display:block;width:100%;box-sizing:border-box;padding:0.75rem;font:inherit;color:var(--wp--preset--color--contrast);background:var(--wp--preset--color--base);border:1px solid var(--wp--preset--color--secondary);border-radius:8px"></textarea></div>
<button type="submit" class="wp-element-button">Request a table</button>
</form>
<!-- /wp:html -->
</section>
<!-- /wp:group -->
</main>
<!-- /wp:group -->
