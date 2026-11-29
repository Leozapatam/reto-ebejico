<?php
/**
 * Plugin Name: Reto Ebéjico - Leaderboard API
 * Description: API REST para la Tabla de Clasificación Global de Reto Ebéjico en Mirada Parda.
 * Version: 1.0.0
 * Author: Mirada Parda
 */

if (!defined('ABSPATH')) {
    exit;
}

add_action('rest_api_init', function () {
    register_rest_route('reto-ebejico/v1', '/scores', [
        [
            'methods'             => 'GET',
            'callback'            => 'reto_ebejico_get_scores',
            'permission_callback' => '__return_true',
        ],
        [
            'methods'             => 'POST',
            'callback'            => 'reto_ebejico_add_score',
            'permission_callback' => '__return_true',
        ],
    ]);

    register_rest_route('reto-ebejico/v1', '/stats', [
        [
            'methods'             => 'GET',
            'callback'            => 'reto_ebejico_get_stats',
            'permission_callback' => '__return_true',
        ],
        [
            'methods'             => 'POST',
            'callback'            => 'reto_ebejico_increment_stats',
            'permission_callback' => '__return_true',
        ],
    ]);
});

function reto_ebejico_get_stats() {
    $total = intval(get_option('reto_ebejico_total_races', 0));
    return rest_ensure_response(['totalRaces' => $total]);
}

function reto_ebejico_increment_stats() {
    $total = intval(get_option('reto_ebejico_total_races', 0)) + 1;
    update_option('reto_ebejico_total_races', $total);
    return rest_ensure_response(['success' => true, 'totalRaces' => $total]);
}

function reto_ebejico_get_scores() {
    $scores = get_option('reto_ebejico_scores', []);
    return rest_ensure_response($scores);
}

function reto_ebejico_add_score($request) {
    $params = $request->get_json_params();
    if (empty($params['name']) || empty($params['timeMs'])) {
        return new WP_Error('invalid_data', 'Nombre y tiempo requeridos', ['status' => 400]);
    }

    $scores = get_option('reto_ebejico_scores', []);
    if (!is_array($scores)) {
        $scores = [];
    }

    $newEntry = [
        'id'            => sanitize_text_field($params['id'] ?? uniqid('sc_')),
        'name'          => sanitize_text_field(mb_substr($params['name'], 0, 24, 'UTF-8')),
        'timeMs'        => intval($params['timeMs']),
        'formattedTime' => sanitize_text_field($params['formattedTime'] ?? ''),
        'topSpeedKmh'   => intval($params['topSpeedKmh'] ?? 0),
        'trackType'     => sanitize_text_field($params['trackType'] ?? 'real'),
        'steerMode'     => sanitize_text_field($params['steerMode'] ?? 'wheel'),
        'date'          => sanitize_text_field($params['date'] ?? current_time('d/m/Y')),
    ];

    $scores[] = $newEntry;
    usort($scores, function ($a, $b) {
        return $a['timeMs'] - $b['timeMs'];
    });
    $scores = array_slice($scores, 0, 100); // Guardar top 100

    update_option('reto_ebejico_scores', $scores);
    return rest_ensure_response(['success' => true, 'scores' => $scores]);
}
