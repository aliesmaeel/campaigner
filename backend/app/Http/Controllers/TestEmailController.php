<?php

namespace App\Http\Controllers;

/**
 * Test emails are campaigns with is_test=true, sent to manual addresses.
 * Reuses CampaignController with isTestMode enabled.
 */
class TestEmailController extends CampaignController
{
    protected bool $isTestMode = true;
}
