<?php

namespace App\Dominio;

/** Regra de negócio violada: vira HTTP 422 com { erro: { codigo, mensagem } }. */
class RegraDeNegocioViolada extends \RuntimeException
{
    public function __construct(public readonly string $codigo, string $mensagem)
    {
        parent::__construct($mensagem);
    }
}
