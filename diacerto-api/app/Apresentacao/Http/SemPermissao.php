<?php

namespace App\Apresentacao\Http;

class SemPermissao extends \RuntimeException
{
    public function __construct(string $mensagem = 'Você não tem permissão para esta ação.')
    {
        parent::__construct($mensagem);
    }
}
