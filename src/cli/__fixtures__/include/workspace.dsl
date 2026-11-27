workspace "Split Shop" "A workspace split across two files with !include" {
  model {
    !include model.dsl

    customer -> shop "Buys from"
    shop -> payments "Charges cards through" "HTTPS"
  }

  views {
    systemContext shop "shop-context" {
      include *
      autoLayout
    }
  }
}
