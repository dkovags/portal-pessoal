<?php

namespace App\Infraestrutura\Postgres;

class FalhaNoBanco extends \RuntimeException
{
    public function __construct(string $mensagem, public readonly mixed $detalhe = null)
    {
        parent::__construct($detalhe === null ? $mensagem : $mensagem . ' ' . (is_scalar($detalhe) ? $detalhe : json_encode($detalhe)));
    }
}
