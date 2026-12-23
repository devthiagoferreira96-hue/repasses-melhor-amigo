insert into public.categorias (id,data) values
('anestesia','{"nome": "Anestesia", "grupo": "plantonista", "regra": "anestesia", "pct": 100, "fixo": null, "porAnimal": null, "resumo": "anestesia", "ordem": 1, "ativo": true}'::jsonb),
('consulta-plantao','{"nome": "Consulta + medicação (plantão)", "grupo": "plantonista", "regra": "percentual", "pct": 35, "fixo": null, "porAnimal": null, "resumo": "consulta", "ordem": 2, "ativo": true}'::jsonb),
('consulta-comercial','{"nome": "Consulta (horário comercial)", "grupo": "plantonista", "regra": "percentual", "pct": 25, "fixo": null, "porAnimal": null, "resumo": "consulta", "ordem": 3, "ativo": true}'::jsonb),
('encaminhados','{"nome": "Encaminhados", "grupo": "plantonista", "regra": "percentual", "pct": 40, "fixo": null, "porAnimal": null, "resumo": "encaminhado", "ordem": 4, "ativo": true}'::jsonb),
('procedimentos','{"nome": "Procedimentos", "grupo": "plantonista", "regra": "percentual", "pct": 30, "fixo": null, "porAnimal": null, "resumo": "procedimento", "ordem": 5, "ativo": true}'::jsonb),
('vacinacao','{"nome": "Vacinação", "grupo": "plantonista", "regra": "percentual", "pct": 15, "fixo": null, "porAnimal": null, "resumo": "vacinacao", "ordem": 6, "ativo": true}'::jsonb),
('internacao','{"nome": "Internação", "grupo": "plantonista", "regra": "internacao", "pct": null, "fixo": 9000, "porAnimal": 3000, "resumo": "internacao", "ordem": 7, "ativo": true}'::jsonb),
('th-radiologia','{"nome": "Radiologia", "grupo": "thvet", "regra": "manual", "pct": null, "fixo": null, "porAnimal": null, "resumo": "radiologia", "ordem": 1, "ativo": true}'::jsonb),
('th-ultrassom','{"nome": "Ultrassonografia", "grupo": "thvet", "regra": "manual", "pct": null, "fixo": null, "porAnimal": null, "resumo": "ultrassom", "ordem": 2, "ativo": true}'::jsonb),
('th-ortopedia','{"nome": "Ortopedia", "grupo": "thvet", "regra": "manual", "pct": null, "fixo": null, "porAnimal": null, "resumo": "ortopedia", "ordem": 3, "ativo": true}'::jsonb);
insert into public.config (id,data) values
('geral','{"corte": 15, "dia1": 1, "dia2": 15, "formas": ["Pix", "Dinheiro", "Transferência bancária", "Cartão"]}'::jsonb);
insert into public.prestadores (id,data) values
('th-vet','{"nome": "TH VET", "tipo": "thvet", "ativo": true, "doc": "", "tel": "", "email": "", "obs": "Radiologia, ultrassonografia e ortopedia", "createdAt": 1766491200000}'::jsonb);
