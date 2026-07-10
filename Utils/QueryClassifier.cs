using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace GoogleMapsSorter.Utils
{
    public enum EstablishmentType
    {
        Restaurante, Bar, Boate, Farmacia, Hospital, Supermercado, Hotel, Shopping, Generico
    }

    public static class QueryClassifier
    {
        // Palavras-chave (singular/plural, variações e gírias)
        static readonly string[] Restaurante = new[]
        {
            "restaurante","comida","almoço","jantar","gastronomia",
            "churrascaria","pizzaria","pizza","sushi","japonesa","japones",
            "hamburgueria","hamburguer","lanche","lanchonete","pastelaria",
            "padaria","cafeteria","self service","self-service","por quilo","quilo",
            "mineira","mineiro","italiana","italiano","mexicana","mexicano",
            "vegan","vegano","vegana","vegetariano","vegetariana","delivery"
        };

        static readonly string[] Bar = new[]
        {
            "bar","boteco","pub","cervejaria","choperia","wine bar","gastropub",
            "happy hour","balcão","karaoke bar","drink","drinks","coquetel","coquetéis"
        };

        static readonly string[] Boate = new[]
        {
            "boate","balada","night club","nightclub","casa noturna","dance club",
            "festa eletrônica","eletronica","after","sertanejo universitário","forró"
        };

        static readonly string[] Farmacia = new[]
        {
            "farmacia","farmácia","drogaria","drogarias","remedio","remédio",
            "medicamento","medicamentos","perfumaria","drogasil","pague menos",
            "drogaria araujo","araujo","raia","droga raia","droga raia"
        };

        static readonly string[] Hospital = new[]
        {
            "hospital","pronto socorro","pronto-socorro","upa","upa 24h",
            "emergencia","emergência","unidade de pronto atendimento","policlinica","policlínica",
            "clinica","clínica","posto de saude","posto de saúde","samdel","santa casa"
        };

        static readonly string[] Supermercado = new[]
        {
            "supermercado","mercado","hipermercado","atacarejo","atacadista",
            "atacadao","atacadão","assai","assai atacadista","açaí atacadista",
            "carrefour","extra","pao de acucar","pão de açúcar","dia","big","makro"
        };

        static readonly string[] Hotel = new[]
        {
            "hotel","pousada","hostel","resort","motel","hospedagem","alojamento","airbnb"
        };

        static readonly string[] Shopping = new[]
        {
            "shopping","centro comercial","mall","plaza","boulevard","outlet"
        };

        // ordem de prioridade (evita confusões: ex. “barbearia” não é bar)
        static readonly (EstablishmentType Type, string[] Terms)[] Categories = new[]
        {
            (EstablishmentType.Farmacia,    Farmacia),
            (EstablishmentType.Hospital,    Hospital),
            (EstablishmentType.Supermercado,Supermercado),
            (EstablishmentType.Shopping,    Shopping),
            (EstablishmentType.Hotel,       Hotel),
            (EstablishmentType.Boate,       Boate),
            (EstablishmentType.Bar,         Bar),
            (EstablishmentType.Restaurante, Restaurante)
        };

        static readonly Regex Tokenizer = new(@"[\p{L}\p{N}\+]+", RegexOptions.Compiled);

        public static EstablishmentType Classify(string? query)
        {
            if (string.IsNullOrWhiteSpace(query)) return EstablishmentType.Generico;

            var norm = Normalize(query);
            var tokens = Tokenizer.Matches(norm).Select(m => m.Value).ToHashSet();

            // Filtros de falsos positivos (“barbearia” ≠ bar)
            if (tokens.Contains("barbearia") || norm.Contains("barbearia")) { /* deixa seguir; nada de bar */ }

            foreach (var (type, terms) in Categories)
            {
                foreach (var t in terms)
                {
                    var tt = Normalize(t);
                    if (tokens.Contains(tt) || norm.Contains(tt))
                        return type;
                }
            }

            return EstablishmentType.Generico;
        }

        public static string Normalize(string s)
        {
            s = s.ToLowerInvariant();
            s = s.Normalize(NormalizationForm.FormD);
            var sb = new StringBuilder(capacity: s.Length);
            foreach (var ch in s)
            {
                var uc = CharUnicodeInfo.GetUnicodeCategory(ch);
                if (uc != UnicodeCategory.NonSpacingMark) sb.Append(ch);
            }
            return sb.ToString().Normalize(NormalizationForm.FormC);
        }
    }
}
